import http from 'node:http';
import express from 'express';
import { config } from './config.ts';
import { errorHandler } from './lib/http.ts';
import { getHealth } from './lib/health.ts';
import { healthRouter } from './routes/health.ts';
import { importsRouter } from './routes/imports.ts';
import { libraryRouter } from './routes/library.ts';
import { lyricsRouter } from './routes/lyrics.ts';
import { musicRouter } from './routes/music.ts';
import { cache } from './services.ts';
import { attachJam } from './jam/socket.ts';

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '100kb' }));

const api = express.Router();
api.use(healthRouter);
api.use(musicRouter);
api.use(lyricsRouter);
api.use(importsRouter);
api.use(libraryRouter);
app.use('/api', api);
app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'Not found' });
});
app.use(errorHandler);

await cache.init();
const server = http.createServer(app);
const io = attachJam(server);
server.listen(config.port, () => {
  console.log(`[hush] server listening on http://localhost:${config.port}`);
  void getHealth().then((h) =>
    console.log(`[hush] yt-dlp ${h.ytdlp.version ?? 'MISSING'} · deno ${h.deno.version ?? 'MISSING'}`),
  );
});

/* Exit promptly on restart/stop: open keep-alive sockets and streams must not hold the process. */
function shutdown(): void {
  void io.close();
  server.close();
  server.closeAllConnections();
  setTimeout(() => process.exit(0), 300).unref();
}
process.once('SIGTERM', shutdown);
process.once('SIGINT', shutdown);
