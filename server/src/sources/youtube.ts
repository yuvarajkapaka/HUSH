import { Innertube } from 'youtubei.js';
import type { AlbumResult, ArtistResult, AudioFormat, SearchType, Track } from '@hush/shared';
import { VIDEO_ID_RE } from '@hush/shared';
import { spawnYtdlp } from '../lib/ytdlp.ts';
import { TtlCache } from '../lib/ttlCache.ts';
import type { AudioDownload, AudioInfo, SearchResults, SourceAdapter } from './SourceAdapter.ts';

/* ------------------------------------------------------------------ */
/* youtubei.js — search & metadata                                     */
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

function artistOf(item: LooseItem): string {
  if (item.artists?.length) return item.artists.map((a) => a.name).join(', ');
  if (typeof item.author === 'string') return item.author;
  return item.author?.name ?? 'Unknown artist';
}

function toTrack(item: LooseItem, fallback?: Partial<Track>): Track | null {
  const videoId = item.video_id ?? item.id;
  if (!videoId || !VIDEO_ID_RE.test(videoId)) return null;
  const album = typeof item.album === 'string' ? item.album : (item.album?.name ?? null);
  return {
    videoId,
    title: text(item.title) || 'Untitled',
    artist: artistOf(item) || fallback?.artist || 'Unknown artist',
    album: album || fallback?.album || null,
    thumbnailUrl: bestThumb(item) || fallback?.thumbnailUrl || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
    durationSec: durationOf(item),
  };
}

const loose = (x: unknown): LooseItem => x as LooseItem;
const nonNull = <T>(x: T | null): x is T => x !== null;

const searchCache = new TtlCache<string, SearchResults>(300, 10 * 60_000);
const trackCache = new TtlCache<string, Track>(2000, 60 * 60_000);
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

function startDownload(id: string, format: AudioFormat, destFile: string): AudioDownload {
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
/* Adapter                                                             */
/* ------------------------------------------------------------------ */

export const youtube: SourceAdapter = {
  async search(query: string, type: SearchType): Promise<SearchResults> {
    const key = `${type}:${query.toLowerCase()}`;
    const hit = searchCache.get(key);
    if (hit) return hit;
    const api = await yt();
    let result: SearchResults;
    if (type === 'songs') {
      const res = await api.music.search(query, { type: 'song' });
      const items = (res.songs?.contents ?? []).map((n) => toTrack(loose(n))).filter(nonNull);
      for (const t of items) trackCache.set(t.videoId, t);
      result = { type, items };
    } else if (type === 'artists') {
      const res = await api.music.search(query, { type: 'artist' });
      const items: ArtistResult[] = (res.artists?.contents ?? []).map((n) => {
        const a = loose(n);
        return {
          id: a.id ?? '',
          name: a.name ?? text(a.title),
          thumbnailUrl: bestThumb(a),
          subtitle: a.subtitle ? text(a.subtitle) : null,
        };
      });
      result = { type, items: items.filter((a) => a.id && a.name) };
    } else {
      const res = await api.music.search(query, { type: 'album' });
      const items: AlbumResult[] = (res.albums?.contents ?? []).map((n) => {
        const a = loose(n);
        return {
          id: a.id ?? '',
          title: text(a.title),
          artist: artistOf(a),
          year: a.year ?? null,
          thumbnailUrl: bestThumb(a),
        };
      });
      result = { type, items: items.filter((a) => a.id && a.title) };
    }
    searchCache.set(key, result);
    return result;
  },

  async getTrack(id: string): Promise<Track> {
    const hit = trackCache.get(id);
    if (hit) return hit;
    // Up-next's first entry is the song itself and, unlike getInfo, includes the album.
    const queue = await this.getUpNext(id).catch(() => [] as Track[]);
    const self = trackCache.get(id);
    if (self) return self;
    const info = await (await yt()).music.getInfo(id);
    const b = info.basic_info;
    const track = toTrack(
      loose({ id, title: b.title, author: b.author, duration: b.duration, thumbnail: b.thumbnail }),
      { album: queue[0]?.album ?? null },
    );
    if (!track) throw new Error('Track not found');
    trackCache.set(id, track);
    return track;
  },

  async getUpNext(id: string): Promise<Track[]> {
    const hit = upNextCache.get(id);
    if (hit) return hit;
    const panel = await (await yt()).music.getUpNext(id, true);
    const all = panel.contents.map((n) => toTrack(loose(n))).filter(nonNull);
    const self = all.find((t) => t.videoId === id);
    if (self) trackCache.set(id, self);
    const rest = all.filter((t) => t.videoId !== id);
    for (const t of rest) trackCache.set(t.videoId, t);
    upNextCache.set(id, rest);
    return rest;
  },

  async getAlbum(id: string) {
    const album = await (await yt()).music.getAlbum(id);
    const header = loose(album.header);
    const cover = bestThumb(header);
    const artist = artistOf(header);
    const meta: AlbumResult = {
      id,
      title: text(header.title),
      artist,
      year: header.year ?? null,
      thumbnailUrl: cover,
    };
    const tracks = album.contents
      .map((n) => toTrack(loose(n), { artist, album: meta.title, thumbnailUrl: cover }))
      .filter(nonNull);
    for (const t of tracks) trackCache.set(t.videoId, t);
    return { album: meta, tracks };
  },

  getAudioStream: startDownload,
};
