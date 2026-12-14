import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { Lyrics, Track } from '@hush/shared';

/** Everything needed to play a song with no network: audio, metadata and lyrics. */
export interface OfflineSong {
  videoId: string;
  track: Track;
  mimeType: string;
  blob: Blob;
  size: number;
  savedAt: number;
}

interface HushDB extends DBSchema {
  audio: { key: string; value: OfflineSong; indexes: { savedAt: number } };
  lyrics: { key: string; value: { videoId: string; lyrics: Lyrics } };
}

let dbp: Promise<IDBPDatabase<HushDB>> | null = null;
function db(): Promise<IDBPDatabase<HushDB>> {
  dbp ??= openDB<HushDB>('hush', 1, {
    upgrade(d) {
      const audio = d.createObjectStore('audio', { keyPath: 'videoId' });
      audio.createIndex('savedAt', 'savedAt');
      d.createObjectStore('lyrics', { keyPath: 'videoId' });
    },
  });
  return dbp;
}

export async function saveSong(song: OfflineSong): Promise<void> {
  await (await db()).put('audio', song);
}

export async function getSong(videoId: string): Promise<OfflineSong | undefined> {
  return (await db()).get('audio', videoId);
}

/** Metadata only (no blobs), newest first — cheap enough to list on every launch. */
export async function listSongs(): Promise<{ track: Track; size: number; savedAt: number }[]> {
  const d = await db();
  const out: { track: Track; size: number; savedAt: number }[] = [];
  let cursor = await d.transaction('audio').store.index('savedAt').openCursor(null, 'prev');
  while (cursor) {
    out.push({ track: cursor.value.track, size: cursor.value.size, savedAt: cursor.value.savedAt });
    cursor = await cursor.continue();
  }
  return out;
}

export async function removeSong(videoId: string): Promise<void> {
  const d = await db();
  await d.delete('audio', videoId);
  await d.delete('lyrics', videoId);
}

export async function saveLyrics(videoId: string, lyrics: Lyrics): Promise<void> {
  await (await db()).put('lyrics', { videoId, lyrics });
}

export async function getLyrics(videoId: string): Promise<Lyrics | undefined> {
  return (await (await db()).get('lyrics', videoId))?.lyrics;
}

/** Asks the browser not to evict downloads under storage pressure. */
export async function requestPersistence(): Promise<void> {
  try {
    if (navigator.storage?.persist && !(await navigator.storage.persisted())) await navigator.storage.persist();
  } catch {
    /* best effort */
  }
}
