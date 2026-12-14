import { useEffect, useState } from 'react';
import type { Lyrics, Track } from '@hush/shared';
import { getLyrics } from '../lib/offline.ts';
import { useDownloads } from '../stores/downloadStore.ts';

const memo = new Map<string, Lyrics>();

type State = { status: 'loading' | 'done' | 'error'; lyrics: Lyrics | null };

/** Lyrics for a track: from the device if downloaded, else from the server (cached in memory). */
export function useLyrics(track: Track | null): State {
  const [state, setState] = useState<State>({ status: 'loading', lyrics: null });
  const key = track ? track.videoId || track.title : '';

  useEffect(() => {
    if (!track) return;
    const hit = memo.get(key);
    if (hit) {
      setState({ status: 'done', lyrics: hit });
      return;
    }
    let alive = true;
    setState({ status: 'loading', lyrics: null });
    const fromDevice = useDownloads.getState().saved.has(track.videoId) ? getLyrics(track.videoId) : Promise.resolve(undefined);
    void fromDevice
      .then(
        (local) =>
          local ??
          fetch(`/api/lyrics?${new URLSearchParams({ title: track.title, artist: track.artist, duration: String(track.durationSec) })}`).then(
            (r) => {
              if (!r.ok) throw new Error(String(r.status));
              return r.json() as Promise<Lyrics>;
            },
          ),
      )
      .then(
        (lyrics) => {
          memo.set(key, lyrics);
          if (alive) setState({ status: 'done', lyrics });
        },
        () => alive && setState({ status: 'error', lyrics: null }),
      );
    return () => {
      alive = false;
    };
  }, [key]);

  return state;
}
