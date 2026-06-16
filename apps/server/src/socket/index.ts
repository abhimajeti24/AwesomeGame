import type { Server as HttpServer } from 'node:http';
import { Server } from 'socket.io';
import { createAdapter } from '@socket.io/redis-adapter';
import { prisma } from '@linkup/db';
import type {
  ClientToServerEvents,
  GameTypeName,
  ServerToClientEvents,
  SocketData,
} from '@linkup/types';
import { env } from '../env.js';
import { authenticate } from '../auth/clerk.js';
import { pubClient, subClient, setPresence, clearPresence } from '../redis/index.js';
import { getGameModule, type GameContext } from '../games/index.js';
import { userRoom } from './rooms.js';
import { analytics } from '../analytics/posthog.js';

export { userRoom };

/** Load the room's couple + game type, building the shared GameContext. */
async function loadContext(
  roomId: string,
): Promise<{ ctx: GameContext; gameType: string } | null> {
  const session = await prisma.gameSession.findUnique({
    where: { id: roomId },
    select: {
      coupleLinkId: true,
      gameType: { select: { name: true } },
      coupleLink: { select: { userAId: true, userBId: true } },
    },
  });
  if (!session || !session.coupleLink.userBId) return null;
  return {
    ctx: {
      roomId,
      coupleLinkId: session.coupleLinkId,
      userAId: session.coupleLink.userAId,
      userBId: session.coupleLink.userBId,
    },
    gameType: session.gameType.name,
  };
}

export type IO = Server<
  ClientToServerEvents,
  ServerToClientEvents,
  Record<string, never>,
  SocketData
>;

const DISCONNECT_GRACE_MS = 10_000; // avoid presence flicker on brief mobile drops
const disconnectTimers = new Map<string, NodeJS.Timeout>();

// In-memory readiness per room: roomId -> Set<userId>. Both partners must signal
// `ready` (asset/question preload) before game_start fires — avoids one-screen-ahead
// desync. Ephemeral by design; a reconnect re-runs the ready handshake.
const roomReady = new Map<string, Set<string>>();

export function createSocketServer(httpServer: HttpServer): IO {
  const io: IO = new Server(httpServer, {
    cors: { origin: env.WEB_ORIGIN, credentials: true },
  });

  io.adapter(createAdapter(pubClient, subClient));

  // Auth middleware: establish identity before any event handling.
  io.use(async (socket, next) => {
    const token = socket.handshake.auth?.token as string | undefined;
    const ctx = await authenticate(token);
    if (!ctx) return next(new Error('unauthorized'));
    socket.data.userId = ctx.userId;
    socket.data.coupleLinkId = ctx.coupleLinkId;
    next();
  });

  io.on('connection', (socket) => {
    const { userId } = socket.data;
    void socket.join(userRoom(userId)); // personal channel for targeted pushes

    // Cancel any pending offline timer (reconnect within grace window).
    const pending = disconnectTimers.get(userId);
    if (pending) {
      clearTimeout(pending);
      disconnectTimers.delete(userId);
    }
    void setPresence(userId, { kind: 'online' });

    // Join a game session room — validate the user is the paired partner.
    socket.on('join_room', async ({ roomId }) => {
      const session = await prisma.gameSession.findUnique({
        where: { id: roomId },
        select: { coupleLinkId: true },
      });
      if (!session || session.coupleLinkId !== socket.data.coupleLinkId) {
        socket.emit('action_rejected', { roomId, reason: 'not_authorized_for_room' });
        return;
      }
      await socket.join(roomId);
      await setPresence(userId, { kind: 'in_room', roomId });
      socket
        .to(roomId)
        .emit('partner_joined', { partnerId: userId, joinedAt: new Date().toISOString() });
    });

    // Both partners ready -> start. Server validates room membership via Socket.IO room.
    socket.on('ready', async ({ roomId }) => {
      const room = io.sockets.adapter.rooms.get(roomId);
      if (!room || !room.has(socket.id)) {
        socket.emit('action_rejected', { roomId, reason: 'not_in_room' });
        return;
      }
      const ready = roomReady.get(roomId) ?? new Set<string>();
      ready.add(userId);
      roomReady.set(roomId, ready);

      if (ready.size >= 2) {
        roomReady.delete(roomId);
        await prisma.gameSession.update({ where: { id: roomId }, data: { status: 'active' } });

        const loaded = await loadContext(roomId);
        const mod = loaded && getGameModule(loaded.gameType as GameTypeName);
        if (!loaded || !mod) {
          socket.emit('action_rejected', { roomId, reason: 'game_not_available' });
          return;
        }
        analytics.sessionStarted(loaded.ctx.coupleLinkId, loaded.gameType, roomId);
        await mod.onStart(io, loaded.ctx); // module owns its game_start emit
      }
    });

    // Route in-game moves to the per-game module (server-authoritative).
    socket.on('player_action', async (action) => {
      const { roomId } = action;
      const room = io.sockets.adapter.rooms.get(roomId);
      if (!room || !room.has(socket.id)) {
        socket.emit('action_rejected', { roomId, reason: 'not_in_room' });
        return;
      }
      const loaded = await loadContext(roomId);
      const mod = loaded && getGameModule(loaded.gameType as GameTypeName);
      if (!loaded || !mod) return;
      await mod.onAction(io, loaded.ctx, userId, action);
    });

    socket.on('disconnect', () => {
      const timer = setTimeout(() => {
        void clearPresence(userId);
        disconnectTimers.delete(userId);
      }, DISCONNECT_GRACE_MS);
      disconnectTimers.set(userId, timer);
    });
  });

  return io;
}
