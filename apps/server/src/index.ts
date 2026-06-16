import { createServer } from 'node:http';
import { env } from './env.js';
import { createApp } from './http/app.js';
import { createSocketServer } from './socket/index.js';

const app = createApp();
const httpServer = createServer(app);
createSocketServer(httpServer);

httpServer.listen(env.PORT, () => {
  console.log(`[server] listening on :${env.PORT} (origin ${env.WEB_ORIGIN})`);
});
