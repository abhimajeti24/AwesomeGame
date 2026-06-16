import { io, type Socket } from 'socket.io-client';
import type { ClientToServerEvents, ServerToClientEvents } from '@linkup/types';

export type AppSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

let socket: AppSocket | null = null;

/**
 * Lazily create the singleton socket connection.
 * `token` is the Clerk session token, sent in the handshake for server-side auth.
 * Socket.IO's built-in reconnection (exponential backoff) handles flaky mobile drops.
 */
export function getSocket(token: string): AppSocket {
  if (socket) return socket;
  const url = process.env.NEXT_PUBLIC_SOCKET_URL ?? 'http://localhost:4000';
  socket = io(url, {
    auth: { token },
    autoConnect: true,
    withCredentials: true,
  });
  return socket;
}

export function disconnectSocket(): void {
  socket?.disconnect();
  socket = null;
}
