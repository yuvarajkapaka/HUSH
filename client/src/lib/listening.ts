import { api } from '../api/client.ts';
import { audioEngine } from '../audio/audioEngine.ts';
import { ListenMeter } from './listenMeter.ts';
import { loadUser } from './user.ts';

/**
 * Measures listening time for the profile, solo or in a Jam, streamed or downloaded. This device keeps
 * a running total per account and sends the total, not the latest bit: a report that gets lost or
 * repeated changes nothing, and songs heard offline are counted once the server is reachable.
 */
interface Saved {
  device: string;
  seconds: number;
}

const SAVE_EVERY_SEC = 5;
const REPORT_EVERY_SEC = 30;
const keyFor = (userId: string) => `hush:listened:${userId}`;

const meter = new ListenMeter();
/** The total the server last confirmed, per account and device id. */
const confirmed = new Map<string, number>();

function read(userId: string): Saved {
  try {
    const v = JSON.parse(localStorage.getItem(keyFor(userId)) ?? 'null') as Partial<Saved> | null;
    if (v && typeof v.device === 'string' && typeof v.seconds === 'number' && Number.isFinite(v.seconds)) return { device: v.device, seconds: v.seconds };
  } catch {
    /* start fresh */
  }
  return { device: crypto.randomUUID(), seconds: 0 };
}

/** Moves what the meter has heard into this device's saved total (read first, as another tab may have added to it). */
function save(): void {
  const user = loadUser();
  if (!user || !meter.pending) return;
  const s = read(user.id);
  localStorage.setItem(keyFor(user.id), JSON.stringify({ device: s.device, seconds: s.seconds + meter.take() }));
}

/** Sends this device's total to the server if it has grown by at least `minSec`. */
export async function reportListening(minSec = 1): Promise<void> {
  save();
  const user = loadUser();
  if (!user) return;
  const s = read(user.id);
  const seconds = Math.floor(s.seconds);
  const key = `${user.id}:${s.device}`;
  if (seconds - (confirmed.get(key) ?? 0) < minSec) return;
  await api.reportListening(s.device, seconds);
  confirmed.set(key, Math.max(seconds, confirmed.get(key) ?? 0));
}

const report = (minSec?: number) => void reportListening(minSec).catch(() => {}); // the next report carries it

let installed = false;

export function installListening(): void {
  if (installed) return;
  installed = true;
  const el = audioEngine.el;
  const now = () => performance.now();
  const anchor = () => meter.anchor(el.currentTime, now());
  const advance = () => {
    // Turned all the way down (or silenced for a clip) isn't listening.
    if (el.seeking || el.muted || el.volume === 0) anchor();
    else meter.advance(el.currentTime, now());
  };

  audioEngine.on('playing', anchor);
  el.addEventListener('seeking', anchor);
  el.addEventListener('emptied', () => meter.stop());
  audioEngine.on('timeupdate', () => {
    advance();
    if (meter.pending < SAVE_EVERY_SEC) return;
    save();
    report(REPORT_EVERY_SEC);
  });
  audioEngine.on('waiting', advance);
  for (const e of ['pause', 'ended'] as const) {
    audioEngine.on(e, () => {
      advance();
      report();
    });
  }
  window.addEventListener('pagehide', () => {
    if (!el.paused) advance();
    report();
  });
}
