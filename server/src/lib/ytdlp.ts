import { execFile, spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { childEnv, config } from '../config.ts';

/** A command plus the fixed arguments that precede yt-dlp's own arguments. */
interface Command {
  file: string;
  prefix: string[];
}

function run(file: string, args: string[], timeoutMs = 15_000): Promise<string> {
  return new Promise((resolve, reject) => {
    // Always an argument array, never a shell string.
    execFile(file, args, { env: childEnv, timeout: timeoutMs, windowsHide: true, shell: false }, (err, stdout) => {
      if (err) reject(err);
      else resolve(stdout.toString().trim());
    });
  });
}

let resolved: Promise<Command | null> | null = null;

/** Finds a working yt-dlp: explicit path, `yt-dlp` on PATH, or `python -m yt_dlp`. */
export function resolveYtdlp(): Promise<Command | null> {
  resolved ??= (async () => {
    const candidates: Command[] = [];
    if (config.ytdlpPath) candidates.push({ file: config.ytdlpPath, prefix: [] });
    candidates.push(
      { file: 'yt-dlp', prefix: [] },
      { file: 'python', prefix: ['-m', 'yt_dlp'] },
      { file: 'python3', prefix: ['-m', 'yt_dlp'] },
      { file: 'py', prefix: ['-m', 'yt_dlp'] },
    );
    for (const c of candidates) {
      try {
        await run(c.file, [...c.prefix, '--version']);
        return c;
      } catch {
        /* try the next one */
      }
    }
    return null;
  })();
  return resolved;
}

export async function ytdlpVersion(): Promise<string> {
  const cmd = await resolveYtdlp();
  if (!cmd) throw new Error('yt-dlp not found. Install it with: python -m pip install -U "yt-dlp[default]"');
  return run(cmd.file, [...cmd.prefix, '--version']);
}

export async function denoVersion(): Promise<string | null> {
  try {
    const out = await run('deno', ['--version']);
    return out.split('\n')[0]?.replace(/^deno\s+/, '').split(' ')[0] ?? null;
  } catch {
    return null;
  }
}

export async function spawnYtdlp(args: string[]): Promise<ChildProcessWithoutNullStreams> {
  const cmd = await resolveYtdlp();
  if (!cmd) throw new Error('yt-dlp not found');
  return spawn(cmd.file, [...cmd.prefix, ...args], { env: childEnv, windowsHide: true, shell: false });
}
