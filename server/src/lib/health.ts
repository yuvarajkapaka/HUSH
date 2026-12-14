import type { HealthStatus } from '@hush/shared';
import { denoVersion, ytdlpVersion } from './ytdlp.ts';
import { spotifyHealth } from '../sources/spotify.ts';
import { noteSpotify } from '../sources/catalogue.ts';

const CHECK_TTL_MS = 60_000;

let cached: HealthStatus | null = null;
let inFlight: Promise<HealthStatus> | null = null;

/** Outcome of the most recent real audio extraction. A failure here means YouTube broke something. */
let lastExtraction: { ok: boolean; error: string | null; at: number } | null = null;

export function recordExtraction(ok: boolean, error: string | null = null): void {
  const changed = lastExtraction?.ok !== ok;
  lastExtraction = { ok, error, at: Date.now() };
  if (changed) cached = null;
}

async function check(): Promise<HealthStatus> {
  let version: string | null = null;
  let error: string | null = null;
  try {
    version = await ytdlpVersion();
  } catch (e) {
    error = e instanceof Error ? e.message : String(e);
  }
  const [deno, spotify] = await Promise.all([denoVersion(), spotifyHealth()]);
  if (version && lastExtraction && !lastExtraction.ok) error = lastExtraction.error ?? 'Audio extraction is failing';
  const ytOk = version !== null && error === null;
  if (spotify.configured) noteSpotify(spotify.ok, spotify.error); // switch back as soon as Spotify works
  return {
    ok: ytOk,
    catalogue: spotify.ok ? 'spotify' : 'youtube',
    spotify,
    ytdlp: { ok: ytOk, version, error },
    deno: { ok: deno !== null, version: deno },
    checkedAt: Date.now(),
  };
}

export async function getHealth(): Promise<HealthStatus> {
  if (cached && Date.now() - cached.checkedAt < CHECK_TTL_MS) return cached;
  inFlight ??= check().finally(() => {
    inFlight = null;
  });
  cached = await inFlight;
  return cached;
}
