import { createServer } from 'node:http';
import { env } from './env.js';
import { createApp } from './http/app.js';
import { createSocketServer } from './socket/index.js';
import { shutdownAnalytics } from './analytics/posthog.js';

const app = createApp();
const httpServer = createServer(app);
const io = createSocketServer(httpServer);
app.set('io', io); // REST routes emit real-time events (e.g. game_invite) via this

httpServer.listen(env.PORT, () => {
  console.log(`[server] listening on :${env.PORT} (origin ${env.WEB_ORIGIN})`);
});

async function gracefulShutdown(signal: string): Promise<void> {
  console.log(`[server] ${signal} received, shutting down`);
  await shutdownAnalytics(); // flush buffered events
  httpServer.close(() => process.exit(0));
}
process.on('SIGTERM', () => void gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => void gracefulShutdown('SIGINT'));
