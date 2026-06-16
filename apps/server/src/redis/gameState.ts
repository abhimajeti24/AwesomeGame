import { redis } from './index.js';

// Hot in-flight game state lives in Redis keyed by room id (per PRD §11).
// On completion a summary is written to Postgres; this key is then dropped.
const key = (roomId: string) => `game:${roomId}`;
const TTL_SECONDS = 60 * 60; // safety expiry for abandoned games

export async function getGameState<T>(roomId: string): Promise<T | null> {
  const raw = await redis.get(key(roomId));
  return raw ? (JSON.parse(raw) as T) : null;
}

export async function setGameState<T>(roomId: string, state: T): Promise<void> {
  await redis.set(key(roomId), JSON.stringify(state), 'EX', TTL_SECONDS);
}

export async function clearGameState(roomId: string): Promise<void> {
  await redis.del(key(roomId));
}
