import fsp from 'node:fs/promises';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import type { Request, Response } from 'express';
import type { AudioFormat } from '@hush/shared';
import { VIDEO_ID_RE } from '@hush/shared';
import type { AudioDownload, AudioSource } from '../sources/SourceAdapter.ts';
import { mimeFor } from '../sources/youtube.ts';
import { recordExtraction } from '../lib/health.ts';
import { HttpError } from '../lib/http.ts';
import { parseRange } from './range.ts';

const INFO_TIMEOUT_MS = 60_000;
const TEMP_EXT = '.download';
const CACHED_NAME_RE = /^([A-Za-z0-9_-]{11})\.(opus|m4a)\.([a-z0-9]+)$/;

interface Entry {
  key: string;
  videoId: string;
  format: AudioFormat;
  /** Path bytes are read from: the temp file while downloading, then the final file. */
  file: string;
  mimeType: string;
  size: number | null;
  complete: boolean;
  readers: number;
  /** Fires `progress` while downloading and `settled` when complete or failed. */
  events: EventEmitter;
  ready: Promise<void>;
  download: AudioDownload | null;
}

export interface CacheStats {
  files: number;
  bytes: number;
  maxBytes: number;
  downloading: number;
}

export class CacheManager {
  private entries = new Map<string, Entry>();
  /** One download at a time per videoId, whatever format was asked for. */
  private videoLocks = new Map<string, Promise<void>>();

  constructor(
    private readonly source: AudioSource,
    private readonly dir: string,
    private readonly maxBytes: number,
  ) {}

  async init(): Promise<void> {
    await fsp.mkdir(this.dir, { recursive: true });
    for (const name of await fsp.readdir(this.dir)) {
      const full = path.join(this.dir, name);
      if (name.endsWith(TEMP_EXT)) {
        await fsp.rm(full, { force: true });
        continue;
      }
      const m = CACHED_NAME_RE.exec(name);
      if (!m) continue;
      const [, videoId, format, ext] = m as unknown as [string, string, AudioFormat, string];
      const stat = await fsp.stat(full);
      this.entries.set(this.keyOf(videoId, format), this.completeEntry(videoId, format, full, mimeFor(ext), stat.size));
    }
    await this.evict();
  }

  private keyOf(videoId: string, format: AudioFormat): string {
    return `${videoId}.${format}`;
  }

  private completeEntry(videoId: string, format: AudioFormat, file: string, mimeType: string, size: number): Entry {
    return {
      key: this.keyOf(videoId, format),
      videoId,
      format,
      file,
      mimeType,
      size,
      complete: true,
      readers: 0,
      events: new EventEmitter(),
      ready: Promise.resolve(),
      download: null,
    };
  }

  /** Returns a cached or in-flight entry, starting a download if neither exists. */
  ensure(videoId: string, format: AudioFormat): Entry {
    if (!VIDEO_ID_RE.test(videoId)) throw new HttpError(400, 'Invalid video id');
    const key = this.keyOf(videoId, format);
    const existing = this.entries.get(key);
    if (existing) return existing;

    const temp = path.join(this.dir, `${key}${TEMP_EXT}`);
    const events = new EventEmitter();
    events.setMaxListeners(0);
    const entry: Entry = {
      key,
      videoId,
      format,
      file: temp,
      mimeType: 'application/octet-stream',
      size: null,
      complete: false,
      readers: 0,
      events,
      ready: Promise.resolve(),
      download: null,
    };
    this.entries.set(key, entry);

    const previous = this.videoLocks.get(videoId) ?? Promise.resolve();
    const run = previous.then(() => this.runDownload(entry, temp));
    const lock = run.then(
      () => undefined,
      () => undefined,
    );
    this.videoLocks.set(videoId, lock);
    void lock.then(() => {
      if (this.videoLocks.get(videoId) === lock) this.videoLocks.delete(videoId);
    });
    entry.ready = run.then(() => undefined);
    entry.ready.catch(() => {});
    return entry;
  }

  /** Resolves once metadata (mime, size) is known — i.e. right before bytes start flowing. */
  private async runDownload(entry: Entry, temp: string): Promise<void> {
    await fsp.rm(temp, { force: true });
    console.log(`[cache] downloading ${entry.key}`);
    const dl = this.source.getAudioStream(entry.videoId, entry.format, temp);
    entry.download = dl;
    dl.onProgress(() => entry.events.emit('progress'));

    const timeout = setTimeout(() => dl.abort(), INFO_TIMEOUT_MS);
    try {
      const info = await dl.info;
      clearTimeout(timeout);
      entry.mimeType = info.mimeType;
      entry.size = info.size;
      recordExtraction(true);
    } catch (e) {
      clearTimeout(timeout);
      this.fail(entry, temp, e);
      throw e;
    }

    // Finish in the background; readers tail the temp file meanwhile.
    void dl.done.then(
      async () => {
        const ext = (await this.extFor(entry)) ?? 'webm';
        const final = path.join(this.dir, `${entry.key}.${ext}`);
        await this.renameWithRetry(temp, final);
        const stat = await fsp.stat(final);
        entry.file = final;
        entry.size = stat.size;
        entry.complete = true;
        entry.download = null;
        entry.events.emit('settled');
        console.log(`[cache] saved ${entry.key} (${(stat.size / 1024 / 1024).toFixed(1)} MB)`);
        await this.evict();
      },
      (e: unknown) => this.fail(entry, temp, e),
    );
  }

  private async extFor(entry: Entry): Promise<string | null> {
    try {
      const info = await entry.download?.info;
      return info?.ext.replace(/[^a-z0-9]/gi, '') || null;
    } catch {
      return null;
    }
  }

  private fail(entry: Entry, temp: string, e: unknown): void {
    const msg = e instanceof Error ? e.message : String(e);
    if (msg !== 'aborted') {
      console.warn(`[cache] download failed for ${entry.key}: ${msg}`);
      recordExtraction(false, msg);
    }
    this.entries.delete(entry.key);
    entry.download = null;
    entry.events.emit('settled', e);
    void fsp.rm(temp, { force: true }).catch(() => {});
  }

  private async renameWithRetry(from: string, to: string): Promise<void> {
    for (let attempt = 0; ; attempt++) {
      try {
        await fsp.rename(from, to);
        return;
      } catch (e) {
        // Windows can briefly hold the file after yt-dlp exits.
        if (attempt >= 10) throw e;
        await new Promise((r) => setTimeout(r, 200));
      }
    }
  }

  /** Start a download in the background without streaming it. */
  prefetch(videoId: string, format: AudioFormat): 'cached' | 'downloading' | 'started' {
    const existing = this.entries.get(this.keyOf(videoId, format));
    if (existing) return existing.complete ? 'cached' : 'downloading';
    this.ensure(videoId, format);
    return 'started';
  }

  /** Streams a track to the client with full HTTP Range support, even while it downloads. */
  async serve(req: Request, res: Response, videoId: string, format: AudioFormat): Promise<void> {
    const entry = this.ensure(videoId, format);
    try {
      await entry.ready;
    } catch (e) {
      throw new HttpError(502, e instanceof Error ? e.message : 'Could not load audio');
    }

    entry.readers++;
    res.on('close', () => {
      entry.readers--;
    });

    if (entry.complete) {
      void this.touch(entry.file);
      await new Promise<void>((resolve, reject) => {
        res.sendFile(
          entry.file,
          { headers: { 'Content-Type': entry.mimeType }, acceptRanges: true, cacheControl: false, lastModified: false },
          (err) => (err && !res.headersSent ? reject(err) : resolve()),
        );
      });
      return;
    }

    res.setHeader('Content-Type', entry.mimeType);
    res.setHeader('Cache-Control', 'no-store');
    const total = entry.size;
    if (total === null) {
      // Size unknown until the end: plain progressive stream, no ranges.
      res.setHeader('Accept-Ranges', 'none');
      res.status(200);
      await this.tail(entry, res, 0, Infinity);
      return;
    }

    res.setHeader('Accept-Ranges', 'bytes');
    const range = parseRange(req.headers.range, total);
    if (range === 'invalid') {
      res.status(416).setHeader('Content-Range', `bytes */${total}`).end();
      return;
    }
    const start = range?.start ?? 0;
    const end = range?.end ?? total - 1;
    res.setHeader('Content-Length', String(end - start + 1));
    if (range) {
      res.status(206).setHeader('Content-Range', `bytes ${start}-${end}/${total}`);
    } else {
      res.status(200);
    }
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    await this.tail(entry, res, start, end);
  }

  /** Reads [start, end] from a file that may still be growing, waiting for new bytes as needed. */
  private async tail(entry: Entry, res: Response, start: number, end: number): Promise<void> {
    const fh = await this.openWhenReady(entry);
    const buf = Buffer.allocUnsafe(64 * 1024);
    let pos = start;
    let closed = false;
    res.on('close', () => {
      closed = true;
    });
    try {
      while (!closed && pos <= end) {
        const want = Math.min(buf.length, end - pos + 1);
        const { bytesRead } = await fh.read(buf, 0, want, pos);
        if (bytesRead > 0) {
          pos += bytesRead;
          const ok = res.write(Buffer.from(buf.subarray(0, bytesRead)));
          if (!ok) await drained(res);
          continue;
        }
        if (entry.complete) break; // no more bytes will ever come
        if (!this.entries.has(entry.key)) throw new Error('download failed');
        await this.waitForBytes(entry);
      }
    } finally {
      await fh.close();
    }
    if (!closed) res.end();
  }

  /**
   * yt-dlp creates the file a moment after announcing the format, and renames it when done,
   * so keep retrying (with the current path) until it can be opened.
   */
  private async openWhenReady(entry: Entry): Promise<fsp.FileHandle> {
    for (;;) {
      try {
        return await fsp.open(entry.file, 'r');
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e;
        if (!entry.complete && !this.entries.has(entry.key)) throw new Error('download failed');
        await this.waitForBytes(entry);
      }
    }
  }

  private waitForBytes(entry: Entry): Promise<void> {
    return new Promise((resolve) => {
      const done = () => {
        clearTimeout(timer);
        entry.events.off('progress', done);
        entry.events.off('settled', done);
        resolve();
      };
      // Progress lines can arrive before the bytes are flushed, so also poll.
      const timer = setTimeout(done, 150);
      entry.events.on('progress', done);
      entry.events.on('settled', done);
    });
  }

  private async touch(file: string): Promise<void> {
    const now = new Date();
    await fsp.utimes(file, now, now).catch(() => {});
  }

  /** Deletes least-recently-played songs until the cache is under its limit. */
  private async evict(): Promise<void> {
    const complete = [...this.entries.values()].filter((e) => e.complete);
    const withTimes = await Promise.all(
      complete.map(async (e) => {
        const st = await fsp.stat(e.file).catch(() => null);
        return { e, size: st?.size ?? 0, played: st?.mtimeMs ?? 0 };
      }),
    );
    let total = withTimes.reduce((n, x) => n + x.size, 0);
    if (total <= this.maxBytes) return;
    withTimes.sort((a, b) => a.played - b.played);
    for (const { e, size } of withTimes) {
      if (total <= this.maxBytes) break;
      if (e.readers > 0) continue;
      this.entries.delete(e.key);
      await fsp.rm(e.file, { force: true }).catch(() => {});
      total -= size;
      console.log(`[cache] evicted ${e.key}`);
    }
  }

  async stats(): Promise<CacheStats> {
    const sizes = await Promise.all(
      [...this.entries.values()].filter((e) => e.complete).map((e) => fsp.stat(e.file).then((s) => s.size, () => 0)),
    );
    return {
      files: sizes.length,
      bytes: sizes.reduce((a, b) => a + b, 0),
      maxBytes: this.maxBytes,
      downloading: [...this.entries.values()].filter((e) => !e.complete).length,
    };
  }

  isCached(videoId: string, format: AudioFormat): boolean {
    return this.entries.get(this.keyOf(videoId, format))?.complete === true;
  }
}

/** Waits for the socket to accept more data (or close), without leaking listeners. */
function drained(res: Response): Promise<void> {
  return new Promise((resolve) => {
    // Already gone: 'close' has fired and will not fire again.
    if (res.destroyed || res.writableEnded) return resolve();
    const done = () => {
      res.off('drain', done);
      res.off('close', done);
      resolve();
    };
    res.on('drain', done);
    res.on('close', done);
  });
}
