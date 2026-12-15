import fsp from 'node:fs/promises';
import type { AudioFormat } from '@hush/shared';
import { config } from '../config.ts';
import { prisma } from '../db.ts';
import { knownTrack, type TrackInfo } from '../lib/trackInfo.ts';
import { findOnJioSaavn, saavnDownload } from './jiosaavn.ts';
import type { AudioDownload, AudioInfo, AudioSource } from './SourceAdapter.ts';
import { videoMeta, youtube } from './youtube.ts';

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
  return videoMeta(videoId).catch(() => null);
}

/**
 * Audio, best source first: JioSaavn's 320 kbps AAC when the same recording is there, otherwise
 * YouTube (Opus/AAC via yt-dlp). Everything is decided before the first byte, so a song never
 * switches source halfway. Set JIOSAAVN=off in .env to use YouTube only.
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

  const done = (async () => {
    let meta: TrackInfo | null = null;
    const song = await withTimeout(
      (async () => {
        meta = await infoFor(videoId);
        return meta ? findOnJioSaavn(meta) : null;
      })().catch((e: unknown) => {
        console.warn(`[audio] JioSaavn lookup failed for ${videoId}: ${e instanceof Error ? e.message : e}`);
        return null;
      }),
      LOOKUP_BUDGET_MS,
    );
    if (aborted) throw new Error('aborted');

    if (song) {
      const dl = saavnDownload(song, format, destFile);
      const ok = await dl.info.then(
        () => true,
        () => false,
      );
      if (ok) {
        audioStats.jiosaavn++;
        console.log(`[audio] ${videoId}: JioSaavn ${song.has320 ? '320' : '160'} kbps ("${song.title}" – ${song.artist})`);
        return run(dl);
      }
      await fsp.rm(destFile, { force: true }).catch(() => {});
      if (aborted) throw new Error('aborted');
    } else {
      audioStats.lookupMisses++;
    }
    const yt = youtube.getAudioStream(videoId, format, destFile);
    const ytOk = await yt.info.then(
      () => true,
      () => false,
    );
    if (ytOk || aborted || !meta) {
      if (ytOk) audioStats.youtube++;
      return run(yt);
    }

    // YouTube refused (common on cloud servers): a looser JioSaavn match beats no song at all.
    const loose = await findOnJioSaavn(meta, { loose: true }).catch(() => null);
    if (loose && loose.id !== song?.id) {
      await fsp.rm(destFile, { force: true }).catch(() => {});
      const dl = saavnDownload(loose, format, destFile);
      if (await dl.info.then(() => true, () => false)) {
        audioStats.jiosaavn++;
        console.log(`[audio] ${videoId}: YouTube unavailable, JioSaavn close match ("${loose.title}" – ${loose.artist})`);
        return run(dl);
      }
    }
    return run(yt); // fails with YouTube's error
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
