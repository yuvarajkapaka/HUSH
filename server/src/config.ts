import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const SERVER_ROOT = path.resolve(import.meta.dirname, '..');
export const REPO_ROOT = path.resolve(SERVER_ROOT, '..');

try {
  process.loadEnvFile(path.join(REPO_ROOT, '.env'));
} catch {
  /* .env is optional in development */
}

const isProd = process.env.NODE_ENV === 'production';

function resolveFromServer(p: string): string {
  return path.isAbsolute(p) ? p : path.resolve(SERVER_ROOT, p);
}

function databaseUrl(): string {
  const raw = process.env.DATABASE_URL ?? 'file:./hush.db';
  const file = raw.replace(/^file:/, '');
  return `file:${resolveFromServer(file)}`;
}

/** Deno is needed by yt-dlp to solve YouTube's JS challenges. Find it even when PATH is stale. */
function findDenoDir(): string | null {
  const explicit = process.env.DENO_PATH;
  if (explicit && fs.existsSync(explicit)) return path.dirname(explicit);
  const exe = process.platform === 'win32' ? 'deno.exe' : 'deno';
  const candidates = [
    path.join(os.homedir(), '.deno', 'bin'),
    process.env.LOCALAPPDATA
      ? path.join(process.env.LOCALAPPDATA, 'Microsoft', 'WinGet', 'Packages', 'DenoLand.Deno_Microsoft.Winget.Source_8wekyb3d8bbwe')
      : '',
    process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'Microsoft', 'WinGet', 'Links') : '',
    '/opt/homebrew/bin',
    '/usr/local/bin',
  ].filter(Boolean);
  return candidates.find((dir) => fs.existsSync(path.join(dir, exe))) ?? null;
}

const denoDir = findDenoDir();

/** Environment for child processes: PATH extended so yt-dlp can find Deno. */
export const childEnv: NodeJS.ProcessEnv = {
  ...process.env,
  PATH: denoDir ? `${denoDir}${path.delimiter}${process.env.PATH ?? ''}` : process.env.PATH,
  PYTHONIOENCODING: 'utf-8',
};

export const config = {
  isProd,
  port: Number(process.env.PORT ?? 3001),
  inviteCode: (process.env.INVITE_CODE ?? '').trim(),
  databaseUrl: databaseUrl(),
  cacheDir: resolveFromServer(process.env.CACHE_DIR ?? './cache'),
  cacheMaxBytes: Math.round(Number(process.env.CACHE_MAX_GB ?? 5) * 1024 ** 3),
  ytdlpPath: process.env.YTDLP_PATH ?? null,
  /** JioSaavn first for audio (320 kbps AAC), YouTube as the fallback. JIOSAAVN=off for YouTube only. */
  jiosaavn: (process.env.JIOSAAVN ?? 'on').trim().toLowerCase() !== 'off',
  /**
   * Whether to try YouTube for audio at all. Off by default on Render, whose IPs Google blocks outright:
   * there every attempt only burns ~30 s before failing. YOUTUBE_AUDIO=on|off overrides.
   */
  youtubeAudio: (process.env.YOUTUBE_AUDIO ?? (process.env.RENDER ? 'off' : 'on')).trim().toLowerCase() !== 'off',
  spotifyClientId: (process.env.SPOTIFY_CLIENT_ID ?? '').trim(),
  spotifyClientSecret: (process.env.SPOTIFY_CLIENT_SECRET ?? '').trim(),
  clientDist: path.join(REPO_ROOT, 'client', 'dist'),
} as const;
