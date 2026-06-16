import type { Server as HttpServer } from 'node:http';
import { Server } from 'socket.io';
import { createAdapter } from '@socket.io/redis-adapter';
import { prisma } from '@linkup/db';
import type {
  ClientToServerEvents,
  ServerToClientEvents,
  SocketData,
} from '@linkup/types';
import { env } from '../env.js';
import { authenticate } from '../auth/clerk.js';
import { pubClient, subClient, setPresence, clearPresence } from '../redis/index.js';

type IO = Server<ClientToServerEvents, ServerToClientEvents, Record<string, never>, SocketData>;

const DISCONNECT_GRACE_MS = 10_000; // avoid presence flicker on brief mobile drops
const disconnectTimers = new Map<string, NodeJS.Timeout>();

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

    // TODO(step 7+): ready / player_action / game handlers wired here per game module.

    socket.on('disconnect', () => {
      // Defer offline by grace period; reconnect cancels it.
      const timer = setTimeout(() => {
        void clearPresence(userId);
        disconnectTimers.delete(userId);
      }, DISCONNECT_GRACE_MS);
      disconnectTimers.set(userId, timer);
    });
  });

  return io;
}
