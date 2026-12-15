import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { childEnv, config, SERVER_ROOT } from '../config.ts';
import { prisma } from '../db.ts';

/**
 * On Render and Hugging Face Spaces the disk is wiped on every restart, so the database is copied to a private
 * Hugging Face dataset (py/cloud_backup.py) every few minutes when it has changed, and once more on
 * shutdown. The start script restores it before the server opens the database. Off everywhere else.
 */
// Hugging Face Spaces set SPACE_ID, Render sets RENDER; anywhere else, HUSH_BACKUP=on.
const enabled = !!process.env.HF_TOKEN && (!!process.env.SPACE_ID || !!process.env.RENDER || process.env.HUSH_BACKUP === 'on');
const SCRIPT = path.join(SERVER_ROOT, 'py', 'cloud_backup.py');
const SECRET = path.join(SERVER_ROOT, '.session-secret');
const EVERY_MS = 3 * 60_000;

let lastHash = '';
let secretSaved = false;
let running: Promise<void> | null = null;
let timer: NodeJS.Timeout | null = null;

function python(args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn('python3', [SCRIPT, ...args], { env: childEnv, stdio: ['ignore', 'inherit', 'inherit'], shell: false });
    child.on('error', reject);
    child.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`backup exited with ${code}`))));
  });
}

async function snapshot(): Promise<void> {
  const dir = path.join(config.cacheDir, '..', 'backup');
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, 'hush.db');
  fs.rmSync(file, { force: true });
  // A consistent copy even while people are using the app.
  await prisma.$executeRawUnsafe(`VACUUM INTO '${file.replaceAll("'", "''")}'`);
  const hash = createHash('sha256').update(fs.readFileSync(file)).digest('hex');
  if (hash !== lastHash) {
    await python(['upload', file, 'hush.db']);
    lastHash = hash;
  }
  if (!secretSaved && fs.existsSync(SECRET)) {
    await python(['upload', SECRET, 'session-secret']);
    secretSaved = true;
  }
}

/** One backup at a time; errors are logged, never thrown (the app keeps working). */
export function backupNow(): Promise<void> {
  if (!enabled) return Promise.resolve();
  running ??= snapshot()
    .catch((e: unknown) => console.warn('[backup] failed:', e instanceof Error ? e.message : e))
    .finally(() => {
      running = null;
    });
  return running;
}

export function startBackups(): void {
  if (!enabled) return;
  console.log('[backup] on: saving the database to your private Hugging Face dataset every 3 minutes when it changes');
  void backupNow();
  timer = setInterval(() => void backupNow(), EVERY_MS);
  timer.unref();
}

/** Last save before the Space sleeps or restarts; gives up after `maxMs`. */
export async function finalBackup(maxMs: number): Promise<void> {
  if (!enabled) return;
  if (timer) clearInterval(timer);
  await Promise.race([backupNow(), new Promise((r) => setTimeout(r, maxMs))]);
}
