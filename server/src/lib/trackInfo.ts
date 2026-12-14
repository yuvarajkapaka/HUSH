import type { Track } from '@hush/shared';
import { TtlCache } from './ttlCache.ts';

/**
 * What the server itself knows about a YouTube video: title, artist and length as they came from
 * Hush's own catalogue (Spotify or YouTube Music), never from a client. Lets the audio layer look the
 * same song up on JioSaavn without trusting metadata a phone sent.
 */
export interface TrackInfo {
  title: string;
  artist: string;
  durationSec: number;
}

const known = new TtlCache<string, TrackInfo>(50_000, 24 * 3_600_000);

export function rememberTrack(t: Pick<Track, 'videoId' | 'title' | 'artist' | 'durationSec'>): void {
  if (!t.videoId || !t.title) return;
  known.set(t.videoId, { title: t.title, artist: t.artist, durationSec: t.durationSec });
}

export const knownTrack = (videoId: string): TrackInfo | undefined => known.get(videoId);
