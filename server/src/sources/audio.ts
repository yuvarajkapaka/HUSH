import fsp from 'node:fs/promises';
import type { AudioFormat } from '@hush/shared';
import { config } from '../config.ts';
import { prisma } from '../db.ts';
import { knownTrack, type TrackInfo } from '../lib/trackInfo.ts';
import { findOnJioSaavn, saavnDownload } from './jiosaavn.ts';
import type { AudioDownload, AudioInfo, AudioSource } from './SourceAdapter.ts';
import { videoMeta, youtube } from './youtube.ts';
import { youtubeUsable, noteYoutube } from '../lib/youtubeAccess.ts';

/** How long the JioSaavn lookup may take before we just use YouTube. */
const LOOKUP_BUDGET_MS = 3_500;

export const audioStats = { jiosaavn: 0, youtube: 0, lookupMisses: 0 };

const withTimeout = <T>(p: Promise<T>, ms: number): Promise<T | null> =>
  Promise.race([p, new Promise<null>((r) => setTimeout(() => r(null), ms).unref())]);

/**
 * Title, artist and length for the JioSaavn lookup. The saved library row comes before YouTube: after a
 * restart the in-memory catalogue is empty, and where YouTube blocks the server (Render) videoMeta
 * fails too, so songs played from a playlist or history would otherwise find nothing.
 */
async function infoFor(videoId: string): Promise<TrackInfo | null> {
  const known = knownTrack(videoId);
  if (known) return known;
  // Before asking YouTube: on a blocked server that takes ~30 s to fail, far past the lookup budget.
  const row = await prisma.track
    .findUnique({ where: { videoId }, select: { title: true, artist: true, durationSec: true } })
    .catch(() => null);
  if (row?.title && row.durationSec) return row;
  return youtubeUsable() ? videoMeta(videoId).catch(() => null) : null;
}

/**
 * Audio, best source first: JioSaavn's 320 kbps AAC when the same recording is there, otherwise
 * YouTube (Opus/AAC via yt-dlp), and a looser JioSaavn match when YouTube can't play it. Where
 * YouTube is out of reach (Render), it is skipped outright. Everything is decided before the first
 * byte, so a song never switches source halfway. Set JIOSAAVN=off in .env to use YouTube only.
 */
function layeredDownload(videoId: string, format: AudioFormat, destFile: string): AudioDownload {
  const listeners: ((n: number) => void)[] = [];
  let current: AudioDownload | null = null;
  let aborted = false;
  let resolveInfo!: (i: AudioInfo) => void;
  let rejectInfo!: (e: Error) => void;
  const info = new Promise<AudioInfo>((res, rej) => {
    resolveInfo = res;
    rejectInfo = rej;
  });
  info.catch(() => {});

  const run = (dl: AudioDownload): Promise<void> => {
    current = dl;
    dl.onProgress((n) => {
      for (const l of listeners) l(n);
    });
    dl.info.then(resolveInfo, () => {});
    return dl.done;
  };
  const checkAborted = (): void => {
    if (aborted) throw new Error('aborted');
  };

  /** A JioSaavn download that has started sending audio, or null (file cleaned up). */
  const trySaavn = async (song: NonNullable<Awaited<ReturnType<typeof findOnJioSaavn>>>, how: string): Promise<AudioDownload | null> => {
    const dl = saavnDownload(song, format, destFile);
    current = dl;
    const failed = await dl.info.then(
      () => null,
      (e: unknown) => (e instanceof Error ? e.message : String(e)),
    );
    if (failed === null) {
      audioStats.jiosaavn++;
      console.log(`[audio] ${videoId}: JioSaavn ${how} ${song.has320 ? '320' : '160'} kbps ("${song.title}" – ${song.artist})`);
      return dl;
    }
    console.warn(`[audio] ${videoId}: found on JioSaavn ("${song.title}") but couldn't download it: ${failed}`);
    await fsp.rm(destFile, { force: true }).catch(() => {});
    return null;
  };

  const done = (async () => {
    const withYoutube = youtubeUsable();
    const metaP = infoFor(videoId).catch(() => null);
    const strict = metaP.then((m) => (m ? findOnJioSaavn(m) : null)).catch((e: unknown) => {
      console.warn(`[audio] JioSaavn lookup failed for ${videoId}: ${e instanceof Error ? e.message : e}`);
      return null;
    });
    // With YouTube to fall back on, don't keep the listener waiting; without it, JioSaavn is the only way.
    const song = withYoutube ? await withTimeout(strict, LOOKUP_BUDGET_MS) : await strict;
    checkAborted();

    if (song) {
      const dl = await trySaavn(song, 'exact');
      if (dl) return run(dl);
      checkAborted();
    } else {
      audioStats.lookupMisses++;
    }

    let yt: AudioDownload | null = null;
    if (withYoutube) {
      yt = youtube.getAudioStream(videoId, format, destFile);
      current = yt;
      const err = await yt.info.then(
        () => null,
        (e: unknown) => (e instanceof Error ? e : new Error(String(e))),
      );
      noteYoutube(!err, err?.message);
      if (!err) {
        audioStats.youtube++;
        return run(yt);
      }
      if (aborted) return run(yt);
      await fsp.rm(destFile, { force: true }).catch(() => {});
    }

    // YouTube can't play it: a looser JioSaavn match (same search results, no extra requests) beats no song at all.
    const meta = await withTimeout(metaP, 5_000);
    const loose = meta ? await findOnJioSaavn(meta, { loose: true }).catch(() => null) : null;
    checkAborted();
    if (loose && loose.id !== song?.id) {
      const dl = await trySaavn(loose, 'close match');
      if (dl) return run(dl);
    }
    if (yt) return run(yt); // fails with YouTube's error
    if (song) throw new Error(`JioSaavn has "${song.title}" but its file server isn't answering`);
    throw new Error(meta ? `"${meta.title}" isn't on JioSaavn, and YouTube is unavailable on this server` : 'Song details unknown');
  })();
  done.catch((e: unknown) => rejectInfo(e instanceof Error ? e : new Error(String(e))));

  return {
    info,
    done,
    onProgress: (cb) => void listeners.push(cb),
    abort: () => {
      aborted = true;
      (current as AudioDownload | null)?.abort();
    },
  };
}

export const audio: AudioSource = {
  findRecordings: (q) => youtube.findRecordings(q),
  getAudioStream: (id, format, dest) => (config.jiosaavn ? layeredDownload(id, format, dest) : youtube.getAudioStream(id, format, dest)),
};
