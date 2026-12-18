import { finalBackup, startBackups } from './lib/cloudBackup.ts';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import express from 'express';
import { config, REPO_ROOT, SERVER_ROOT } from './config.ts';
import { errorHandler } from './lib/http.ts';
import { getHealth } from './lib/health.ts';
import { hasInvite, inviteCode, inviteEnabled, inviteGate, inviteRotates, inviteRouter, normalizeCode } from './lib/invite.ts';
import { accountRouter } from './routes/account.ts';
import { healthRouter } from './routes/health.ts';
import { importsRouter } from './routes/imports.ts';
import { libraryRouter } from './routes/library.ts';
import { meRouter } from './routes/me.ts';
import { lyricsRouter } from './routes/lyrics.ts';
import { musicRouter } from './routes/music.ts';
import { cache } from './services.ts';
import { stopExtractor } from './lib/warmExtractor.ts';
import { attachJam } from './jam/socket.ts';
import { warmJioSaavn } from './sources/jiosaavn.ts';

if (inviteEnabled() && !inviteRotates && normalizeCode(inviteCode).length < 8) {
  console.warn('[hush] INVITE_CODE is short and easy to guess. Leave it empty to get a fresh random code on every start.');
}
const indexHtml = path.join(config.clientDist, 'index.html');
if (config.isProd && !fs.existsSync(indexHtml)) {
  console.error('[hush] No client build found. Run `npm run build` first.');
  process.exit(1);
}

const app = express();
app.disable('x-powered-by');
app.use((_req, res, next) => {
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'same-origin',
    ...(config.isProd ? { 'X-Frame-Options': 'SAMEORIGIN' } : {}),
  });
  next();
});
// Digital Asset Links: proves the Hush Android app (android/) belongs to this site, so it opens full screen
// with no browser bar. Public by design (Android fetches it without an invite), so it sits before the gate.
const assetLinks = path.join(REPO_ROOT, 'android', 'assetlinks.json');
app.get('/.well-known/assetlinks.json', (_req, res) => {
  if (!fs.existsSync(assetLinks)) return void res.status(404).end();
  res.type('application/json').sendFile(assetLinks);
});
// "Are you awake?" for the app (it shows "Waking Hush up…" while this is slow) and Render's health check.
// Says nothing about the user or the server, so it sits before the invite gate.
app.get('/api/ping', (_req, res) => {
  res.set('Cache-Control', 'no-store').status(204).end();
});
app.use(inviteRouter);
app.use(inviteGate);
app.use(express.json({ limit: '100kb' }));

const api = express.Router();
api.use(healthRouter);
api.use(accountRouter);
api.use(musicRouter);
api.use(lyricsRouter);
api.use(importsRouter);
api.use(libraryRouter);
api.use(meRouter);
app.use('/api', api);
app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'Not found' });
});

if (config.isProd) {
  // Hashed assets are immutable; the shell, service worker and manifest must always revalidate.
  app.use(
    express.static(config.clientDist, {
      index: false,
      setHeaders(res, file) {
        const rel = path.relative(config.clientDist, file).replace(/\\/g, '/');
        res.set('Cache-Control', rel.startsWith('assets/') ? 'public, max-age=31536000, immutable' : 'no-cache');
      },
    }),
  );
  // SPA fallback: every other GET is a client route (/jam/ABCDEF, /playlist/…).
  app.get(/^\/(?!api\/|socket\.io\/).*/, (_req, res) => {
    res.set('Cache-Control', 'no-cache').sendFile(indexHtml);
  });
}
app.use(errorHandler);

await cache.init();
const server = http.createServer(app);
const io = attachJam(server, inviteEnabled() ? { authorize: hasInvite } : {});
server.listen(config.port, () => {
  startBackups();
  warmJioSaavn(); // so the first song after a wake doesn't wait on sleeping relays
  console.log(`[hush] server listening on http://localhost:${config.port}`);
  if (inviteEnabled()) {
    console.log(`\n  Invite code: ${inviteCode}${inviteRotates ? '   (new every start; people already in stay in)' : ''}\n`);
    // Also in a gitignored file, for when the server runs in the background.
    fs.writeFileSync(path.join(SERVER_ROOT, 'invite-code.txt'), `${inviteCode}\n`);
  }
  void getHealth().then((h) =>
    console.log(
      `[hush] yt-dlp ${h.ytdlp.version ?? 'MISSING'} · deno ${h.deno.version ?? 'MISSING'} · invite ${inviteEnabled() ? 'on' : 'OFF'}${config.youtubeAudio ? '' : ' · YouTube audio off'}${config.isProd ? ' · serving client/dist' : ''}`,
    ),
  );
});

/* Exit promptly on restart/stop: open keep-alive sockets and streams must not hold the process. */
async function shutdown(): Promise<void> {
  stopExtractor();
  void io.close();
  server.close();
  server.closeAllConnections();
  // On Hugging Face: one last save of the database before the Space sleeps (no-op elsewhere).
  await finalBackup(8000);
  process.exit(0);
}
process.once('SIGTERM', () => void shutdown());
process.once('SIGINT', () => void shutdown());
