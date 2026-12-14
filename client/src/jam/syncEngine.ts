import { EV, type RoomState } from '@hush/shared';
import { audioEngine } from '../audio/audioEngine.ts';
import { usePlayer, type QueueEntry } from '../stores/playerStore.ts';
import type { JamSocket } from './socket.ts';

/** How often each phone checks its drift against the room clock. */
const CHECK_MS = 2000;
/** Beyond this, jump straight to the right spot. */
const SEEK_THRESHOLD_MS = 300;
/** Below this, leave it alone. Between the two, nudge the playback rate. */
const OK_THRESHOLD_MS = 40;

/**
 * Keeps this device's audio locked to the room:
 *   position = (Date.now() + offset) − startedAt
 * Large drift → seek. Medium drift → play 3% slower/faster until caught up. Small → nothing.
 */
export class SyncEngine {
  private room: RoomState | null = null;
  private loadedItemId: string | null = null;
  private startTimer: ReturnType<typeof setTimeout> | undefined;
  private driftTimer: ReturnType<typeof setInterval> | undefined;
  private offs: (() => void)[] = [];
  private playingReport: ReturnType<typeof setTimeout> | undefined;
  private lastReported: boolean | null = null;

  constructor(
    private readonly socket: JamSocket,
    private getOffset: () => number,
    private readonly onNeedsGesture: (needed: boolean) => void,
  ) {}

  start(): void {
    this.driftTimer = setInterval(() => this.correct(), CHECK_MS);
    this.offs.push(
      // Correct as soon as audio is ready, rather than waiting for the next check.
      audioEngine.on('canplay', () => this.applyTransport()),
      audioEngine.on('ended', () => {
        const id = this.room?.current?.id;
        if (id) this.socket.emit(EV.playerEnded, { itemId: id });
      }),
      audioEngine.on('playing', () => this.reportPlaying(true)),
      audioEngine.on('pause', () => this.reportPlaying(false)),
      audioEngine.on('waiting', () => this.reportPlaying(false)),
    );
  }

  stop(): void {
    clearInterval(this.driftTimer);
    clearTimeout(this.startTimer);
    clearTimeout(this.playingReport);
    for (const off of this.offs) off();
    this.offs = [];
    this.room = null;
    this.loadedItemId = null;
    audioEngine.setRate(1);
    audioEngine.unload();
  }

  private serverNow(): number {
    return Date.now() + this.getOffset();
  }

  /** Where the room says playback is right now, in ms. */
  private expectedMs(): number {
    const r = this.room;
    if (!r) return 0;
    if (r.isPlaying && r.startedAt !== null) return this.serverNow() - r.startedAt;
    return r.pausedAtMs ?? 0;
  }

  apply(room: RoomState): void {
    this.room = room;
    this.mirrorToPlayer(room);
    if (!room.current) {
      if (this.loadedItemId) audioEngine.unload();
      this.loadedItemId = null;
      clearTimeout(this.startTimer);
      return;
    }
    if (room.current.id !== this.loadedItemId) {
      this.loadedItemId = room.current.id;
      // A late joiner jumps straight to the right second.
      audioEngine.load(room.current.track.videoId, Math.max(0, this.expectedMs() / 1000));
    }
    this.applyTransport();
  }

  /** Play/pause/seek to match the room right now. */
  private applyTransport(): void {
    const r = this.room;
    if (!r?.current) return;
    clearTimeout(this.startTimer);
    const exp = this.expectedMs();
    if (r.isPlaying) {
      if (exp < 0) {
        // The start is scheduled slightly in the future: be ready at 0:00 and go on time.
        audioEngine.pause();
        if (audioEngine.currentTime > 0.05) audioEngine.seek(0);
        this.startTimer = setTimeout(() => this.playLocal(), -exp);
        return;
      }
      if (Math.abs(audioEngine.currentTime * 1000 - exp) > SEEK_THRESHOLD_MS) audioEngine.seek(exp / 1000);
      this.playLocal();
    } else {
      audioEngine.pause();
      audioEngine.setRate(1);
      if (Math.abs(audioEngine.currentTime * 1000 - exp) > SEEK_THRESHOLD_MS) audioEngine.seek(exp / 1000);
    }
  }

  private playLocal(): void {
    audioEngine.play().then(
      () => this.onNeedsGesture(false),
      // Browsers block sound until the person taps something on this page.
      () => this.onNeedsGesture(true),
    );
  }

  /** Called after a user gesture (e.g. "Tap to listen") so audio may start. */
  unlock(): void {
    this.applyTransport();
  }

  private correct(): void {
    const r = this.room;
    const el = audioEngine.el;
    if (!r?.isPlaying || el.paused || el.seeking || el.readyState < 3) return;
    const drift = el.currentTime * 1000 - this.expectedMs();
    const abs = Math.abs(drift);
    if (abs > SEEK_THRESHOLD_MS) {
      audioEngine.setRate(1);
      audioEngine.seek(this.expectedMs() / 1000);
    } else if (abs > OK_THRESHOLD_MS) {
      // Ahead → slow down a touch; behind → speed up a touch.
      audioEngine.setRate(drift > 0 ? 0.97 : 1.03);
    } else {
      audioEngine.setRate(1);
    }
  }

  private reportPlaying(playing: boolean): void {
    clearTimeout(this.playingReport);
    this.playingReport = setTimeout(() => {
      if (this.lastReported === playing) return;
      this.lastReported = playing;
      this.socket.emit(EV.memberPlaying, { isPlaying: playing });
    }, 300);
  }

  /** The mini player, Now Playing and queue UI all read the player store, so mirror the room into it. */
  private mirrorToPlayer(room: RoomState): void {
    const entries: QueueEntry[] = room.current
      ? [room.current, ...room.queue].map((q) => ({ uid: q.id, track: q.track }))
      : [];
    usePlayer.setState({
      queue: entries,
      original: entries,
      index: 0,
      shuffle: false,
      repeat: 'off',
      duration: room.current?.track.durationSec ?? 0,
      isPlaying: room.isPlaying,
      ...(room.current ? {} : { position: 0, isBuffering: false }),
    });
  }
}
