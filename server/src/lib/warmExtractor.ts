import { execFile, spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import path from 'node:path';
import { promisify } from 'node:util';
import { VIDEO_ID_RE, type AudioFormat } from '@hush/shared';
import { childEnv, SERVER_ROOT } from '../config.ts';

/**
 * A long-lived Python process with yt_dlp already imported (server/py/extractor.py) that
 * downloads songs with yt-dlp's own downloader. Skipping interpreter start-up per song saves
 * ~2–4 s on the first play. It exits after 10 idle minutes to give the memory back, and
 * callers fall back to the yt-dlp CLI if it isn't available.
 */
export interface WarmInfo {
  formatId: string;
  ext: string;
  size: number | null;
}

export interface WarmHandlers {
  onInfo(info: WarmInfo): void;
  onProgress(bytes: number): void;
}

export interface WarmDownload {
  done: Promise<void>;
  cancel(): void;
}

const SCRIPT = path.join(SERVER_ROOT, 'py', 'extractor.py');
const IDLE_MS = 10 * 60_000;
/** No message at all for this long means the download is stuck. */
const STALL_MS = 45_000;
const run = promisify(execFile);

let python: Promise<string | null> | null = null;
/** The first Python on PATH that can import yt_dlp, or null. */
function findPython(): Promise<string | null> {
  python ??= (async () => {
    for (const exe of ['python', 'python3', 'py']) {
      try {
        await run(exe, ['-c', 'import yt_dlp'], { env: childEnv, windowsHide: true, timeout: 20_000 });
        return exe;
      } catch {
        /* try the next one */
      }
    }
    console.warn('[hush] warm extractor off: no Python with yt_dlp found; using the yt-dlp CLI');
    return null;
  })();
  return python;
}

type Pending = WarmHandlers & { resolve: () => void; reject: (e: Error) => void; timer: NodeJS.Timeout };

let proc: ChildProcessWithoutNullStreams | null = null;
let ready: Promise<void> | null = null;
let nextId = 1;
const pending = new Map<number, Pending>();
let idleTimer: NodeJS.Timeout | null = null;
const crashes: number[] = [];
let disabledUntil = 0;

function failAll(err: Error): void {
  for (const [id, p] of pending) {
    clearTimeout(p.timer);
    p.reject(err);
    pending.delete(id);
  }
}

function touchIdle(): void {
  if (idleTimer) clearTimeout(idleTimer);
  idleTimer = setTimeout(() => {
    if (pending.size === 0 && proc) proc.stdin.end(); // graceful: the script exits when stdin closes
    else touchIdle();
  }, IDLE_MS);
  idleTimer.unref();
}

async function start(): Promise<void> {
  const exe = await findPython();
  if (!exe) throw new Error('warm extractor unavailable');
  const child = spawn(exe, ['-u', SCRIPT], { env: childEnv, windowsHide: true, shell: false });
  proc = child;
  let buf = '';
  let markReady!: () => void;
  const isReady = new Promise<void>((res, rej) => {
    markReady = res;
    child.once('error', rej);
    child.once('exit', () => rej(new Error('extractor exited during start-up')));
  });
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', (chunk: string) => {
    buf += chunk;
    let nl: number;
    while ((nl = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, nl);
      buf = buf.slice(nl + 1);
      let msg: { ready?: boolean; id?: number; type?: string; error?: string; bytes?: number } & Partial<WarmInfo>;
      try {
        msg = JSON.parse(line) as typeof msg;
      } catch {
        continue;
      }
      if (msg.ready) {
        markReady();
        continue;
      }
      const id = msg.id;
      const p = id !== undefined ? pending.get(id) : undefined;
      if (!p || id === undefined) continue;
      p.timer.refresh();
      if (msg.type === 'info') {
        p.onInfo({
          formatId: String(msg.formatId ?? '?'),
          ext: String(msg.ext ?? 'webm'),
          size: typeof msg.size === 'number' && msg.size > 0 ? msg.size : null,
        });
      } else if (msg.type === 'progress') {
        if (typeof msg.bytes === 'number') p.onProgress(msg.bytes);
      } else if (msg.type === 'done' || msg.type === 'error') {
        pending.delete(id);
        clearTimeout(p.timer);
        if (msg.type === 'done') p.resolve();
        else p.reject(new Error(msg.error ?? 'download failed'));
      }
    }
  });
  child.stderr.resume(); // yt_dlp is quiet; never let a full pipe block it
  child.on('exit', (code) => {
    if (proc === child) {
      proc = null;
      ready = null;
    }
    failAll(new Error('extractor stopped'));
    if (code !== 0 && code !== null) {
      const now = Date.now();
      crashes.push(now);
      while (crashes.length && (crashes[0] ?? 0) < now - 120_000) crashes.shift();
      if (crashes.length >= 3) {
        disabledUntil = now + 10 * 60_000;
        console.warn('[hush] warm extractor keeps crashing; using the yt-dlp CLI for 10 minutes');
      }
    }
  });
  await isReady;
}

function ensure(): Promise<void> {
  if (Date.now() < disabledUntil) return Promise.reject(new Error('warm extractor paused'));
  if (!proc || !ready) {
    ready = start();
    ready.catch(() => {
      ready = null;
    });
  }
  return ready;
}

/** Starts the helper ahead of time (e.g. when someone searches) so the first play is quicker. */
export function warmUp(): void {
  void ensure()
    .then(touchIdle)
    .catch(() => {});
}

/** Downloads one song into `dest` (an absolute path ending in `.download`). */
export function warmDownload(videoId: string, format: AudioFormat, dest: string, handlers: WarmHandlers): WarmDownload {
  const id = nextId++;
  let cancelled = false;
  const done = (async () => {
    if (!VIDEO_ID_RE.test(videoId)) throw new Error('invalid video id');
    await ensure();
    const child = proc;
    if (!child) throw new Error('extractor not running');
    if (cancelled) throw new Error('aborted');
    touchIdle();
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(id);
        child.stdin.write(`${JSON.stringify({ cancel: id })}\n`);
        reject(new Error('download stalled'));
      }, STALL_MS);
      pending.set(id, { ...handlers, resolve, reject, timer });
      child.stdin.write(`${JSON.stringify({ id, videoId, format, dest })}\n`);
    });
  })();
  return {
    done,
    cancel() {
      cancelled = true;
      proc?.stdin.write(`${JSON.stringify({ cancel: id })}\n`);
    },
  };
}

export function stopExtractor(): void {
  proc?.kill();
  proc = null;
}
