import fs from 'node:fs';
import type { AudioFormat, Track } from '@hush/shared';
import type { TrackInfo } from '../lib/trackInfo.ts';
import { config } from '../config.ts';
import { TtlCache } from '../lib/ttlCache.ts';
import { normalize, scoreCandidate } from './matcher.ts';
import type { AudioDownload, AudioInfo } from './SourceAdapter.ts';

/**
 * JioSaavn as the preferred audio source: official releases as 320 kbps AAC, fetched in about a
 * second. Uses only jiosaavn.com's own web API (the calls its website makes), no third-party mirrors.
 * A song is used only when it's clearly the same recording (title, artist, length within 4 s, no
 * remix/live/lofi variants); anything else falls back to YouTube.
 */
const API = 'https://www.jiosaavn.com/api.php';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const HEADERS = {
  'User-Agent': UA,
  Accept: 'application/json, text/plain, */*',
  Referer: 'https://www.jiosaavn.com/',
  // Which languages search should favour; cc=in asks for the Indian catalogue even from a server
  // abroad (Render is in Singapore, where JioSaavn otherwise hides most English songs).
  Cookie: 'L=hindi%2Cenglish%2Ctelugu%2Ctamil%2Cpunjabi%2Cmalayalam%2Ckannada%2Cbengali%2Cmarathi; DL=english; cc=in',
};
const MIN_SCORE = 0.75;
const MAX_DURATION_DIFF = 4;

interface SaavnSong {
  id: string;
  title: string;
  /** The main artists, and for Indian songs everyone credited with the music (see creditsOf). */
  artist: string;
  durationSec: number;
  encryptedUrl: string;
  has320: boolean;
  /** Ready-made CDN link from a relay (see relaySearch); used instead of encryptedUrl. */
  directUrl?: string;
}

const unescapeHtml = (s: string): string =>
  s.replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>');

type Credit = { name?: string; role?: string };

const INDIAN_LANGUAGE = /^(hindi|tamil|telugu|punjabi|malayalam|kannada|marathi|gujarati|bengali|bhojpuri|haryanvi|rajasthani|odia|assamese|urdu)$/i;

/**
 * Who a song is by. For Indian songs that's the main artists plus singers and composers (not lyricists
 * or the film's cast), as JioSaavn often puts the composer first where YouTube Music puts the singers.
 * Elsewhere only the main artists count: a cover credits the original's writer too, and would pass for it.
 */
export function creditsOf(language: string | undefined, primary: Credit[] = [], all: Credit[] = []): string {
  const extra = INDIAN_LANGUAGE.test(language ?? '') ? all.filter((a) => /singer|music|primary|featured/i.test(a.role ?? '')) : [];
  const names = [...primary, ...extra].map((a) => unescapeHtml(a.name ?? '').trim());
  return [...new Set(names.filter(Boolean))].join(', ');
}

async function call<T>(params: Record<string, string>): Promise<T> {
  const qs = new URLSearchParams({ _format: 'json', _marker: '0', api_version: '4', ctx: 'web6dot0', ...params });
  const res = await fetch(`${API}?${qs}`, { headers: HEADERS, signal: AbortSignal.timeout(6_000) });
  if (!res.ok) throw new Error(`JioSaavn ${params.__call} failed (${res.status})`);
  return (await res.json()) as T;
}

type RawSong = {
  id?: string;
  title?: string;
  language?: string;
  more_info?: {
    duration?: string;
    encrypted_media_url?: string;
    '320kbps'?: string;
    artistMap?: { primary_artists?: Credit[]; artists?: Credit[] };
  };
};

async function search(query: string): Promise<SaavnSong[]> {
  const data = await call<{ results?: RawSong[] }>({ __call: 'search.getResults', q: query, n: '10', p: '1' });
  return (data.results ?? []).flatMap((r): SaavnSong[] => {
    const m = r.more_info ?? {};
    if (!r.id || !r.title || !m.encrypted_media_url) return [];
    return [
      {
        id: r.id,
        title: unescapeHtml(r.title),
        artist: creditsOf(r.language, m.artistMap?.primary_artists, m.artistMap?.artists),
        durationSec: Number(m.duration ?? 0) || 0,
        encryptedUrl: m.encrypted_media_url,
        has320: m['320kbps'] === 'true',
      },
    ];
  });
}

/**
 * Public JioSaavn relays running in India (the same ones PulseWave uses), asked alongside JioSaavn
 * itself: from servers abroad JioSaavn hides most English songs. Only the song search goes through
 * them; audio still comes from JioSaavn's CDN.
 */
const RELAYS = ['https://jiosaavn-api-privatecvc2.vercel.app/search/songs', 'https://jiosavan-api-with-playlist.vercel.app/api/search/songs'];
const CDN_URL = /^https:\/\/aac\.saavncdn\.com\/[\w/-]+\.mp4$/;

type RelaySong = {
  id?: string;
  name?: string;
  language?: string;
  duration?: string | number;
  primaryArtists?: string;
  featuredArtists?: string;
  artists?: { primary?: Credit[]; all?: Credit[] };
  downloadUrl?: { quality?: string; link?: string; url?: string }[];
};

async function relaySearch(base: string, query: string): Promise<SaavnSong[]> {
  const res = await fetch(`${base}?${new URLSearchParams({ query, limit: '10' })}`, {
    headers: { 'User-Agent': UA, Accept: 'application/json' },
    // Vercel relays take ~3 s to wake up; they're asked in parallel, so a generous limit costs nothing.
    signal: AbortSignal.timeout(7_000),
  });
  if (!res.ok) throw new Error(`relay ${new URL(base).hostname} failed (${res.status})`);
  const data = (await res.json()) as { data?: { results?: RelaySong[] } };
  return (data.data?.results ?? []).flatMap((r): SaavnSong[] => {
    const best = r.downloadUrl?.at(-1);
    const url = best?.link ?? best?.url ?? '';
    if (!r.id || !r.name || !CDN_URL.test(url)) return [];
    const artist = r.primaryArtists !== undefined ? unescapeHtml([r.primaryArtists, r.featuredArtists].filter(Boolean).join(', ')) : creditsOf(r.language, r.artists?.primary, r.artists?.all);
    return [
      {
        id: r.id,
        title: unescapeHtml(r.name),
        artist,
        durationSec: Number(r.duration ?? 0) || 0,
        encryptedUrl: '',
        has320: /_320\.mp4$/.test(url),
        directUrl: url,
      },
    ];
  });
}

let relaysWarmedAt = 0;

/** Wakes the relays (Vercel functions sleep) when someone is likely to press play soon. */
export function warmJioSaavn(): void {
  if (!config.jiosaavn || Date.now() - relaysWarmedAt < 4 * 60_000) return;
  relaysWarmedAt = Date.now();
  for (const base of RELAYS) void relaySearch(base, 'hits').catch(() => {});
}

/** Video-title noise that isn't part of the song's name. */
const NOISE = /\((?:[^)]*\b(?:official|video|audio|lyrics?|lyrical|visuali[sz]er|remaster(?:ed)?|4k|hd|full song|music video)\b[^)]*)\)|\[[^\]]*\]/gi;

/** "(2013 Remaster)" is still the same recording; anything else in the brackets, such as "Live", stays. */
export const withoutRemaster = (title: string): string =>
  title.replace(/[([]\s*(?:\d{4}\s+)?(?:digital(?:ly)?\s+)?remaster(?:ed)?(?:\s+version)?(?:\s+\d{4})?\s*[)\]]/gi, ' ').replace(/\s+/g, ' ').trim();

/** The song's own name: no "(feat. …)", "(From …)", "(Official Video)", nor an "Artist - " prefix. */
export function bareTitle(info: TrackInfo): string {
  let title = info.title.replace(NOISE, ' ').replace(/\((feat|ft|with|from)\.?[^)]*\)/gi, ' ');
  const dash = title.split(/\s[-–—|]\s/);
  if (dash.length > 1) {
    // "Artist - Song" (typical video title) → "Song"; "Song - Subtitle" → "Song".
    const first = normalize(dash[0] ?? '');
    const artistWords = normalize(info.artist);
    title = first && artistWords && (artistWords.includes(first) || first.includes(artistWords)) ? dash.slice(1).join(' ') : (dash[0] ?? title);
  }
  return title.replace(/\s+/g, ' ').trim();
}

/** The query JioSaavn understands best: the bare title plus the main artist. */
function queryFor(info: TrackInfo): string {
  const artist = info.artist.split(/,|&| x | feat\.? /i)[0]?.trim() ?? '';
  return `${bareTitle(info)} ${artist}`.replace(/\s+/g, ' ').trim();
}

/**
 * Wider searches for when that finds nothing: the title with everything in brackets dropped (extras like
 * "((Remix) Bonus Track)" throw the search off), with and without the artist (names are spelled differently).
 * Only the search is wider; a match has to pass the same checks against the full title.
 */
export function widerQueries(info: TrackInfo): string[] {
  let title = bareTitle(info);
  for (let prev = ''; prev !== title; ) {
    prev = title;
    title = title.replace(/\([^()]*\)|\[[^[\]]*\]/g, ' ');
  }
  title = title.replace(/[()[\]]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!title) return [];
  const first = queryFor(info);
  return [...new Set([queryFor({ ...info, title }), title])].filter((q) => q !== first);
}

/**
 * Search results per query from every source: JioSaavn itself and each relay, all asked at once.
 * A source that failed (timeout, outage) drops the entry, so the next play asks again instead of
 * the song counting as "not on JioSaavn" for hours.
 */
type Lookup = Promise<SaavnSong[]>;
const lookupCache = new TtlCache<string, Lookup[]>(5_000, 6 * 3_600_000);

function lookups(query: string): Lookup[] {
  const hit = lookupCache.get(query);
  if (hit) return hit;
  const all = [search(query), ...RELAYS.map((base) => relaySearch(base, query))];
  lookupCache.set(query, all);
  for (const p of all) {
    p.catch(() => {
      if (lookupCache.get(query) === all) lookupCache.delete(query);
    });
  }
  return all;
}

/** The first match any source yields, without waiting for slower ones; null once all came up empty. */
function firstMatch(sources: Lookup[], pick: (songs: SaavnSong[]) => SaavnSong | null): Promise<SaavnSong | null> {
  return new Promise((resolve) => {
    let left = sources.length;
    for (const source of sources) {
      source
        .then((songs) => {
          const song = pick(songs);
          if (song) resolve(song);
        }, () => {})
        .finally(() => {
          if (--left === 0) resolve(null);
        });
    }
  });
}

/** Asks every source; if none has it but some didn't answer, asks those once more before giving up. */
async function lookFor(queries: string[], pick: (songs: SaavnSong[]) => SaavnSong | null): Promise<SaavnSong | null> {
  if (!queries.length) return null;
  for (let attempt = 0; ; attempt++) {
    const sources = queries.flatMap(lookups);
    const song = await firstMatch(sources, pick);
    if (song || attempt > 0) return song;
    const results = await Promise.allSettled(sources);
    if (!results.some((r) => r.status === 'rejected')) return null;
  }
}

/** Loose matching: a stricter title/artist bar, and the length only has to be in the same ballpark. */
const LOOSE_MIN_SCORE = 0.85;
const LOOSE_MAX_DURATION_DIFF = 90;

/**
 * The JioSaavn song that is the same recording as `info`, or null.
 * `loose` is the last resort when YouTube can't play the video at all (cloud servers are often
 * blocked): a music video with an intro or outro then still finds the song itself. It reuses the
 * strict lookup's search results, so it costs no extra requests.
 */
export async function findOnJioSaavn(info: TrackInfo, { loose = false }: { loose?: boolean } = {}): Promise<SaavnSong | null> {
  const want: Track = { videoId: 'want', title: bareTitle(info), artist: info.artist, album: null, thumbnailUrl: '', durationSec: info.durationSec };
  const artistUnknown = !info.artist || info.artist === 'Unknown artist';
  const pick = (songs: SaavnSong[]): SaavnSong | null => {
    let best: { song: SaavnSong; score: number } | null = null;
    for (const song of songs) {
      const title = withoutRemaster(song.title);
      // Length must be known on both sides and nearly identical: that's what makes it the same recording.
      const maxDiff = loose ? LOOSE_MAX_DURATION_DIFF : MAX_DURATION_DIFF;
      if (!info.durationSec || !song.durationSec || Math.abs(info.durationSec - song.durationSec) > maxDiff) continue;
      // No artist to compare: only the very same title at the very same length will do.
      if (artistUnknown && (loose || normalize(title) !== normalize(want.title) || Math.abs(info.durationSec - song.durationSec) > 2)) continue;
      const score = scoreCandidate(artistUnknown ? { ...want, artist: song.artist } : want, { ...want, videoId: song.id, title, artist: song.artist, durationSec: loose ? info.durationSec : song.durationSec });
      if (score >= (loose ? LOOSE_MIN_SCORE : MIN_SCORE) && score > (best?.score ?? 0)) best = { song, score };
    }
    return best?.song ?? null;
  };
  return (await lookFor([queryFor(info)], pick)) ?? lookFor(widerQueries(info), pick);
}

type RelaySuggestion = {
  name?: string;
  duration?: string | number;
  album?: { name?: string };
  artists?: { primary?: { name?: string }[] };
  image?: { url?: string; link?: string }[];
};

/**
 * JioSaavn's "more like this" for a song, as catalogue tracks without audio yet (videoId '').
 * Used for Up Next where YouTube blocks the server. Goes through a relay in India for the same
 * reason as relaySearch.
 */
export async function saavnSuggestions(info: TrackInfo, limit = 15): Promise<Track[]> {
  const seed = await findOnJioSaavn(info);
  if (!seed || !/^[\w-]{4,20}$/.test(seed.id)) return [];
  const res = await fetch(`https://jiosavan-api-with-playlist.vercel.app/api/songs/${seed.id}/suggestions?limit=${limit}`, {
    headers: { 'User-Agent': UA, Accept: 'application/json' },
    signal: AbortSignal.timeout(6_000),
  });
  if (!res.ok) throw new Error(`JioSaavn suggestions failed (${res.status})`);
  const data = (await res.json()) as { data?: RelaySuggestion[] };
  return (data.data ?? []).flatMap((s): Track[] => {
    const artist = (s.artists?.primary ?? []).map((a) => a.name ?? '').filter(Boolean).join(', ');
    const img = s.image?.at(-1);
    const thumb = img?.url ?? img?.link ?? '';
    if (!s.name || !artist) return [];
    return [
      {
        videoId: '',
        title: unescapeHtml(s.name),
        artist: unescapeHtml(artist),
        album: s.album?.name ? unescapeHtml(s.album.name) : null,
        thumbnailUrl: /^https:\/\/[a-z0-9.-]+\.saavncdn\.com\//i.test(thumb) ? thumb : '',
        durationSec: Number(s.duration ?? 0) || 0,
      },
    ];
  });
}

/** A playable 320 kbps (or best available) URL for a song, plus the headers the CDN wants. */
async function mediaUrl(song: SaavnSong): Promise<string[]> {
  // The same file at a lower bitrate, in case the 320 one is missing.
  if (song.directUrl) return [...new Set([song.directUrl, song.directUrl.replace(/_320\.mp4$/, '_160.mp4')])];
  const urls: string[] = [];
  const data = await call<{ auth_url?: string }>({
    __call: 'song.generateAuthToken',
    url: song.encryptedUrl,
    bitrate: song.has320 ? '320' : '160',
  }).catch(() => null);
  const auth = data?.auth_url;
  if (auth && /^https:\/\/[a-z0-9.-]+\.saavncdn\.com\//i.test(auth)) {
    urls.push(auth);
    // Same file on the unsigned AAC host: a fallback if the signed link is refused.
    urls.push(auth.replace(/^https:\/\/[^/]+(\/[^?]*).*$/, 'https://aac.saavncdn.com$1'));
  }
  return urls;
}

/** How long JioSaavn's file server gets to start answering. It normally takes well under a second. */
const CDN_TIMEOUT_MS = 5_000;
const CDN_TRIES = 3;

/** Opens an audio link from byte `from`; null if this try failed. Only the wait for an answer is timed, not the download. */
async function openAudio(url: string, from: number, aborted: AbortSignal): Promise<Response | null> {
  const slow = new AbortController();
  const timer = setTimeout(() => slow.abort(), CDN_TIMEOUT_MS);
  try {
    const r = await fetch(url, {
      headers: { 'User-Agent': UA, Referer: 'https://www.jiosaavn.com/', ...(from ? { Range: `bytes=${from}-` } : {}) },
      signal: AbortSignal.any([aborted, slow.signal]),
    });
    if (r.status === (from ? 206 : 200) && r.body && /audio|mp4|octet-stream/.test(r.headers.get('content-type') ?? '')) return r;
    await r.body?.cancel().catch(() => {});
    return null;
  } catch (e) {
    if (aborted.aborted) throw e;
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Downloads a JioSaavn song into `destFile`. Rejects `info` (so the caller can fall back to YouTube)
 * if nothing playable comes back before the first byte.
 */
export function saavnDownload(song: SaavnSong, _format: AudioFormat, destFile: string): AudioDownload {
  const controller = new AbortController();
  const listeners: ((n: number) => void)[] = [];
  let resolveInfo!: (i: AudioInfo) => void;
  let rejectInfo!: (e: Error) => void;
  const info = new Promise<AudioInfo>((res, rej) => {
    resolveInfo = res;
    rejectInfo = rej;
  });
  info.catch(() => {});

  const done = (async () => {
    let res: Response | null = null;
    let from = '';
    try {
      // One dropped connection mustn't cost the song: go through the links again before giving up.
      for (let attempt = 1; !res && attempt <= CDN_TRIES; attempt++) {
        for (const url of await mediaUrl(song)) {
          res = await openAudio(url, 0, controller.signal);
          if (res) {
            from = url;
            break;
          }
        }
      }
      if (!res?.body) throw new Error('no playable JioSaavn link');
    } catch (e) {
      const err = e instanceof Error ? e : new Error(String(e));
      rejectInfo(err);
      throw err;
    }

    const size = Number(res.headers.get('content-length')) || null;
    const out = fs.createWriteStream(destFile);
    resolveInfo({ formatId: `jiosaavn-${song.has320 ? 320 : 160}`, ext: 'm4a', mimeType: 'audio/mp4', size });
    let bytes = 0;
    try {
      for (let resumes = 0; ; resumes++) {
        try {
          for await (const chunk of res.body as unknown as AsyncIterable<Uint8Array>) {
            if (!out.write(chunk)) await new Promise((r) => out.once('drain', r));
            bytes += chunk.length;
            for (const l of listeners) l(bytes);
          }
        } catch (e) {
          if (controller.signal.aborted || !size) throw e;
        }
        if (!size || bytes >= size || resumes >= CDN_TRIES) break;
        // Cut off partway: carry on from the last byte, so whoever is listening doesn't notice.
        const rest = await openAudio(from, bytes, controller.signal);
        if (rest) res = rest;
      }
      await new Promise<void>((r, j) => out.end((e?: Error | null) => (e ? j(e) : r())));
      if (size && bytes !== size) throw new Error(`JioSaavn download cut short (${bytes}/${size})`);
    } catch (e) {
      out.destroy();
      throw controller.signal.aborted ? new Error('aborted') : e;
    }
  })();
  done.catch(() => {});

  return {
    info,
    done,
    onProgress: (cb) => void listeners.push(cb),
    abort: () => controller.abort(),
  };
}
