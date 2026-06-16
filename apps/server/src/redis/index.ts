import { Redis } from 'ioredis';
import { env } from '../env.js';
import type { PresenceState } from '@linkup/types';

// Base client for presence reads/writes.
export const redis = new Redis(env.REDIS_URL, { maxRetriesPerRequest: null });

// Separate pub/sub pair for the Socket.IO Redis adapter (multi-instance scaling).
// Required from day one so adding instances later needs no code change.
export const pubClient = new Redis(env.REDIS_URL, { maxRetriesPerRequest: null });
export const subClient = pubClient.duplicate();

const PRESENCE_TTL_SECONDS = 60; // refreshed on heartbeat

const presenceKey = (userId: string) => `presence:${userId}`;

export async function setPresence(userId: string, state: PresenceState): Promise<void> {
  await redis.set(presenceKey(userId), JSON.stringify(state), 'EX', PRESENCE_TTL_SECONDS);
}

export async function refreshPresenceTtl(userId: string): Promise<void> {
  await redis.expire(presenceKey(userId), PRESENCE_TTL_SECONDS);
}

export async function getPresence(userId: string): Promise<PresenceState> {
  const raw = await redis.get(presenceKey(userId));
  if (!raw) return { kind: 'offline' };
  return JSON.parse(raw) as PresenceState;
}

export async function clearPresence(userId: string): Promise<void> {
  await setPresence(userId, { kind: 'offline' });
}
