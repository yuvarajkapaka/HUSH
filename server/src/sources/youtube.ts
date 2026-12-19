import { Innertube } from 'youtubei.js';
import { rememberTrack, type TrackInfo } from '../lib/trackInfo.ts';
import type { AlbumResult, ArtistResult, AudioFormat, SearchType, Track } from '@hush/shared';
import { VIDEO_ID_RE } from '@hush/shared';
import { spawnYtdlp } from '../lib/ytdlp.ts';
import { warmDownload } from '../lib/warmExtractor.ts';
import { TtlCache } from '../lib/ttlCache.ts';
import type { AudioDownload, AudioInfo, AudioSource, SearchResults } from './SourceAdapter.ts';

/* ------------------------------------------------------------------ */
/* youtubei.js — finding the recording                                     */
/* ------------------------------------------------------------------ */

/** The subset of youtubei.js node fields we read. Nodes vary by type, so every field is optional. */
interface LooseText {
  toString(): string;
}
interface LooseThumb {
  url: string;
  width?: number;
}
interface LooseItem {
  id?: string;
  video_id?: string;
  item_type?: string;
  title?: string | LooseText;
  name?: string;
  artists?: { name: string }[];
  author?: string | { name: string };
  album?: { name: string } | string;
  duration?: { seconds: number } | number;
  year?: string;
  subtitle?: LooseText;
  thumbnails?: LooseThumb[];
  thumbnail?: LooseThumb[] | { contents?: LooseThumb[] };
  flex_columns?: { title?: LooseText }[];
}

let client: Promise<Innertube> | null = null;
function yt(): Promise<Innertube> {
  client ??= Innertube.create({ retrieve_player: false, generate_session_locally: true }).catch((e: unknown) => {
    client = null;
    throw e;
  });
  return client;
}

const text = (v: string | LooseText | undefined): string => (v === undefined ? '' : String(v)).trim();

function bestThumb(item: LooseItem): string {
  const raw = item.thumbnails ?? (Array.isArray(item.thumbnail) ? item.thumbnail : item.thumbnail?.contents) ?? [];
  const sorted = [...raw].sort((a, b) => (b.width ?? 0) - (a.width ?? 0));
  const url = sorted[0]?.url ?? '';
  // Google image CDN accepts any size in the URL; ask for a crisp square.
  return url.replace(/=w\d+-h\d+/, '=w544-h544');
}

function durationOf(item: LooseItem): number {
  if (typeof item.duration === 'number') return Math.round(item.duration);
  return Math.round(item.duration?.seconds ?? 0);
}

/** The artist's name, or '' if the item doesn't say. */
function artistOf(item: LooseItem): string {
  if (item.artists?.length) return item.artists.map((a) => a.name).join(', ');
  if (typeof item.author === 'string') return item.author;
  if (item.author?.name) return item.author.name;
  // Artists without a YouTube Music page (common for regional songs) are only in the row's second line:
  // "Anuradha Sriram, Karthik • Thotti Jaya • 5:34".
  const parts = text(item.flex_columns?.[1]?.title).split(' • ');
  if (/^(song|video)$/i.test(parts[0] ?? '')) parts.shift();
  return parts.length >= 3 && /^\d+(:\d\d)+$/.test(parts.at(-1) ?? '') ? (parts[0] ?? '').trim() : '';
}

function toTrack(item: LooseItem, fallback?: Partial<Track>): Track | null {
  const videoId = item.video_id ?? item.id;
  if (!videoId || !VIDEO_ID_RE.test(videoId)) return null;
  const album = typeof item.album === 'string' ? item.album : (item.album?.name ?? null);
  const track: Track = {
    videoId,
    title: text(item.title) || 'Untitled',
    artist: artistOf(item) || fallback?.artist || 'Unknown artist',
    album: album || fallback?.album || null,
    thumbnailUrl: bestThumb(item) || fallback?.thumbnailUrl || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
    durationSec: durationOf(item),
  };
  rememberTrack(track);
  return track;
}

const loose = (x: unknown): LooseItem => x as LooseItem;
const nonNull = <T>(x: T | null): x is T => x !== null;

const recordingCache = new TtlCache<string, Track[]>(500, 30 * 60_000);
const searchCache = new TtlCache<string, SearchResults>(300, 10 * 60_000);
const upNextCache = new TtlCache<string, Track[]>(300, 30 * 60_000);

/* ------------------------------------------------------------------ */
/* yt-dlp — audio                                                      */
/* ------------------------------------------------------------------ */

/** 251 = Opus in WebM, 140 = AAC in M4A. Never transcode, never MP3. */
const FORMAT_SELECTORS: Record<AudioFormat, string> = {
  opus: '251/140/bestaudio',
  m4a: '140/bestaudio[ext=m4a]/bestaudio',
};

export function mimeFor(ext: string): string {
  if (ext === 'webm' || ext === 'weba') return 'audio/webm';
  if (ext === 'm4a' || ext === 'mp4') return 'audio/mp4';
  if (ext === 'opus' || ext === 'ogg') return 'audio/ogg';
  return 'application/octet-stream';
}

function parseNum(v: string | undefined): number | null {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : null;
}

/** Slow path: one yt-dlp process per song, which downloads the file itself. */
function cliDownload(id: string, format: AudioFormat, destFile: string): AudioDownload {
  const listeners: ((n: number) => void)[] = [];
  let resolveInfo!: (i: AudioInfo) => void;
  let rejectInfo!: (e: Error) => void;
  const info = new Promise<AudioInfo>((res, rej) => {
    resolveInfo = res;
    rejectInfo = rej;
  });
  info.catch(() => {}); // surfaced through `done`
  let child: Awaited<ReturnType<typeof spawnYtdlp>> | null = null;
  let aborted = false;

  const done = (async () => {
    child = await spawnYtdlp([
      '--no-playlist',
      '--no-warnings',
      '--newline',
      '--progress',
      '--progress-template',
      'download:HUSHPROG %(progress.downloaded_bytes)s',
      '-f',
      FORMAT_SELECTORS[format],
      // Only plain https audio formats are used; the HLS/DASH manifests just cost time.
      '--extractor-args',
      'youtube:skip=hls,dash',
      '--no-part',
      '--fixup',
      'never',
      '--no-mtime',
      '--print',
      'before_dl:HUSHINFO %(format_id)s %(ext)s %(filesize)s',
      '--no-simulate',
      '-o',
      destFile,
      '--', // the id is validated, but ids may start with "-": never let one be read as a flag
      `https://www.youtube.com/watch?v=${id}`,
    ]);
    if (aborted) child.kill();
    let stderr = '';
    let buf = '';
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk: string) => {
      buf += chunk;
      let nl: number;
      while ((nl = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, nl).trim();
        buf = buf.slice(nl + 1);
        if (line.startsWith('HUSHINFO ')) {
          // Only an exact size is trusted: an approximate one would corrupt Range math.
          const [, formatId = '?', ext = 'webm', size] = line.split(' ');
          resolveInfo({ formatId, ext, mimeType: mimeFor(ext), size: parseNum(size) });
        } else if (line.startsWith('HUSHPROG ')) {
          const n = parseNum(line.split(' ')[1]);
          if (n !== null) for (const l of listeners) l(n);
        }
      }
    });
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', (c: string) => {
      stderr = (stderr + c).slice(-4000);
    });
    const code = await new Promise<number | null>((res, rej) => {
      child?.on('error', rej);
      child?.on('close', res);
    });
    if (code !== 0) {
      const msg = aborted ? 'aborted' : (stderr.match(/ERROR:.*$/m)?.[0] ?? `yt-dlp exited with ${code}`);
      const err = new Error(msg);
      rejectInfo(err);
      throw err;
    }
  })();
  done.catch((e: unknown) => rejectInfo(e instanceof Error ? e : new Error(String(e))));

  return {
    info,
    done,
    onProgress: (cb) => listeners.push(cb),
    abort: () => {
      aborted = true;
      child?.kill();
    },
  };
}

/* ------------------------------------------------------------------ */
/* Fast path: warm in-process yt-dlp, CLI as the fallback            */
/* ------------------------------------------------------------------ */

/** Warm helper first; if it fails before any audio arrives, the CLI takes over cleanly. */
function startDownload(id: string, format: AudioFormat, destFile: string): AudioDownload {
  const listeners: ((n: number) => void)[] = [];
  const emit = (n: number) => {
    for (const l of listeners) l(n);
  };
  let resolveInfo!: (i: AudioInfo) => void;
  let rejectInfo!: (e: Error) => void;
  const info = new Promise<AudioInfo>((res, rej) => {
    resolveInfo = res;
    rejectInfo = rej;
  });
  info.catch(() => {});
  let infoSent = false;
  let aborted = false;
  let current: { cancel(): void } | null = null;

  const done = (async () => {
    const warm = warmDownload(id, format, destFile, {
      onInfo: (i) => {
        infoSent = true;
        resolveInfo({ formatId: i.formatId, ext: i.ext, mimeType: mimeFor(i.ext), size: i.size });
      },
      onProgress: emit,
    });
    current = warm;
    try {
      await warm.done;
      return;
    } catch (e) {
      if (infoSent || aborted) throw e;
      console.warn(`[hush] warm download failed for ${id} (${e instanceof Error ? e.message : String(e)}); using yt-dlp CLI`);
    }
    const fb = cliDownload(id, format, destFile);
    current = { cancel: () => fb.abort() };
    fb.onProgress(emit);
    fb.info.then(resolveInfo, rejectInfo);
    await fb.done;
  })();
  done.catch((e: unknown) => rejectInfo(e instanceof Error ? e : new Error(String(e))));

  return {
    info,
    done,
    onProgress: (cb) => listeners.push(cb),
    abort: () => {
      aborted = true;
      (current as { cancel(): void } | null)?.cancel();
    },
  };
}

/* ------------------------------------------------------------------ */
/* Adapter                                                             */
/* ------------------------------------------------------------------ */

/**
 * YouTube is only the audio source now: the catalogue (search, albums, radio) is Spotify.
 * The matcher uses `findRecordings` to find the exact YouTube upload of a Spotify track.
 */
/** YouTube's own title, channel and length for a video (for the JioSaavn lookup). */
export async function videoMeta(videoId: string): Promise<TrackInfo | null> {
  if (!VIDEO_ID_RE.test(videoId)) return null;
  const api = await yt();
  const b = (await api.getBasicInfo(videoId)).basic_info;
  if (!b.title || !b.duration) return null;
  const info = { title: b.title, artist: (b.author ?? '').replace(/\s+-\s+Topic$/i, ''), durationSec: b.duration };
  rememberTrack({ videoId, ...info });
  return info;
}

export const youtube: AudioSource = {
  async findRecordings(query: string): Promise<Track[]> {
    const key = query.toLowerCase();
    const hit = recordingCache.get(key);
    if (hit) return hit;
    const api = await yt();
    const res = await api.music.search(query, { type: 'song' });
    const items = (res.songs?.contents ?? []).map((n) => toTrack(loose(n))).filter(nonNull);
    recordingCache.set(key, items);
    return items;
  },

  getAudioStream: startDownload,
};

/* ------------------------------------------------------------------ */
/* Fallback catalogue (YouTube Music), used only while Spotify is      */
/* unavailable — see sources/catalogue.ts                              */
/* ------------------------------------------------------------------ */

export const youtubeCatalogue = {
  async search(query: string, type: SearchType): Promise<SearchResults> {
    const key = `${type}:${query.toLowerCase()}`;
    const hit = searchCache.get(key);
    if (hit) return hit;
    const api = await yt();
    let result: SearchResults;
    if (type === 'songs') {
      result = { type, items: await youtube.findRecordings(query) };
    } else if (type === 'artists') {
      const res = await api.music.search(query, { type: 'artist' });
      const items: ArtistResult[] = (res.artists?.contents ?? []).map((n) => {
        const a = loose(n);
        return { id: a.id ?? '', name: a.name ?? text(a.title), thumbnailUrl: bestThumb(a), subtitle: a.subtitle ? text(a.subtitle) : null };
      });
      result = { type, items: items.filter((a) => a.id && a.name) };
    } else {
      const res = await api.music.search(query, { type: 'album' });
      const items: AlbumResult[] = (res.albums?.contents ?? []).map((n) => {
        const a = loose(n);
        return { id: a.id ?? '', title: text(a.title), artist: artistOf(a) || 'Unknown artist', year: a.year ?? null, thumbnailUrl: bestThumb(a) };
      });
      result = { type, items: items.filter((a) => a.id && a.title) };
    }
    searchCache.set(key, result);
    return result;
  },

  /** YouTube Music's own "up next" radio for a video. */
  async upNext(videoId: string): Promise<Track[]> {
    const hit = upNextCache.get(videoId);
    if (hit) return hit;
    const panel = await (await yt()).music.getUpNext(videoId, true);
    const rest = panel.contents
      .map((n) => toTrack(loose(n)))
      .filter(nonNull)
      .filter((t) => t.videoId !== videoId);
    upNextCache.set(videoId, rest);
    return rest;
  },

  /** Radio for any track; Spotify tracks without audio yet are looked up by name first. */
  async radio(seed: Track): Promise<Track[]> {
    let id = seed.videoId;
    if (!id) id = (await youtube.findRecordings(`${seed.title} ${seed.artist.split(',')[0] ?? ''}`))[0]?.videoId ?? '';
    return id ? this.upNext(id) : [];
  },

  async discover(): Promise<Track[]> {
    const r = await this.search('top hits this week', 'songs');
    return r.type === 'songs' ? r.items : [];
  },

  async getAlbum(id: string): Promise<{ album: AlbumResult; tracks: Track[] }> {
    const album = await (await yt()).music.getAlbum(id);
    const header = loose(album.header);
    const cover = bestThumb(header);
    const artist = artistOf(header) || 'Unknown artist';
    const meta: AlbumResult = { id, title: text(header.title), artist, year: header.year ?? null, thumbnailUrl: cover };
    const tracks = album.contents.map((n) => toTrack(loose(n), { artist, album: meta.title, thumbnailUrl: cover })).filter(nonNull);
    return { album: meta, tracks };
  },
};
