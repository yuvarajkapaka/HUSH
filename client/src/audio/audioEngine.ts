import type { AudioFormat } from '@hush/shared';
import { streamUrl } from '../api/client.ts';

type EngineEvent =
  | 'timeupdate'
  | 'durationchange'
  | 'play'
  | 'pause'
  | 'playing'
  | 'waiting'
  | 'ended'
  | 'error'
  | 'loadedmetadata'
  | 'canplay';

/**
 * iOS suspends Web Audio when the screen locks, which would silence a media element routed
 * through it. There we skip the analyser so background and lock-screen playback keep working.
 */
const isIOS =
  /iP(hone|ad|od)/.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

/** 5-band EQ: low shelf, three peaks, high shelf. */
export const EQ_BANDS = [
  { freq: 60, type: 'lowshelf', label: '60' },
  { freq: 230, type: 'peaking', label: '230' },
  { freq: 910, type: 'peaking', label: '910' },
  { freq: 3600, type: 'peaking', label: '3.6k' },
  { freq: 14000, type: 'highshelf', label: '14k' },
] as const satisfies readonly { freq: number; type: BiquadFilterType; label: string }[];

export interface EqSettings {
  gains: number[];
  compressor: boolean;
}

const EQ_KEY = 'hush:eq';
const FLAT: EqSettings = { gains: [0, 0, 0, 0, 0], compressor: false };

function loadEq(): EqSettings {
  try {
    const v = JSON.parse(localStorage.getItem(EQ_KEY) ?? 'null') as EqSettings | null;
    if (v && Array.isArray(v.gains) && v.gains.length === 5) return { gains: v.gains.map(Number), compressor: !!v.compressor };
  } catch {
    /* fall through */
  }
  return FLAT;
}

/** How long after an interruption (call, another app's video) coming back to Hush still resumes the music. */
const RESUME_WINDOW_MS = 60 * 60 * 1000;

/** For a downloaded song, a promise of its audio; null (synchronously) to stream it. */
type OfflineSource = (videoId: string) => Promise<Blob | null> | null;

/** Wraps the single <audio> element, its Web Audio graph (EQ → compressor → analyser), and format negotiation. */
class AudioEngine {
  readonly el: HTMLAudioElement;
  readonly format: AudioFormat;
  /** False on iOS, where audio stays outside Web Audio so lock-screen playback works. */
  readonly supportsEffects = !isIOS && typeof AudioContext !== 'undefined';
  private ctx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private filters: BiquadFilterNode[] = [];
  private compressor: DynamicsCompressorNode | null = null;
  /** Last stage before the speakers: used for gentle fades. */
  private master: GainNode | null = null;
  private eq: EqSettings = loadEq();
  private currentId: string | null = null;
  private offline: OfflineSource | null = null;
  private objectUrl: string | null = null;
  /** Set while a downloaded song's blob is being read; play() waits for it. */
  private loading: Promise<void> | null = null;
  private wantPlay = false;

  constructor() {
    this.el = new Audio();
    this.el.preload = 'auto';
    this.el.crossOrigin = 'anonymous';
    // Opus (WebM) is the best quality YouTube offers; fall back to AAC where it's unsupported.
    this.format = this.el.canPlayType('audio/webm; codecs="opus"') ? 'opus' : 'm4a';
    // Keep pitch natural when Jam nudges the rate by ±3%.
    this.el.preservesPitch = true;

    // A pause we didn't ask for (a phone call, another app's video) is an interruption, not a stop.
    // The browser resumes by itself after short ones like calls; otherwise we pick up again when Hush is back on screen.
    this.el.addEventListener('pause', () => {
      if (this.wantPlay && !this.el.ended && !this.el.error) this.interruptedAt = Date.now();
    });
    this.el.addEventListener('play', () => {
      this.interruptedAt = 0;
      if (this.ctx?.state === 'suspended') void this.ctx.resume();
    });
    const onBack = () => {
      if (document.visibilityState === 'visible') this.resumeAfterInterruption();
    };
    document.addEventListener('visibilitychange', onBack);
    window.addEventListener('focus', onBack);
    window.addEventListener('pageshow', onBack);
  }

  /** When the last interruption ended; 0 if none is pending. */
  private interruptedAt = 0;

  private resumeAfterInterruption(): void {
    if (!this.interruptedAt || !this.wantPlay || !this.el.paused || !this.currentId) return;
    // Long gone (a film, the night): don't surprise anyone with music.
    if (Date.now() - this.interruptedAt > RESUME_WINDOW_MS) {
      this.interruptedAt = 0;
      this.wantPlay = false;
      return;
    }
    void this.play().catch(() => {});
  }

  get videoId(): string | null {
    return this.currentId;
  }

  get currentTime(): number {
    return this.el.currentTime;
  }

  get duration(): number {
    return Number.isFinite(this.el.duration) ? this.el.duration : 0;
  }

  get paused(): boolean {
    return this.el.paused;
  }

  setOfflineSource(fn: OfflineSource): void {
    this.offline = fn;
  }

  /** Loads a song: from the offline store if downloaded, otherwise streamed from the server. */
  load(videoId: string, startAtSec = 0): void {
    if (this.currentId === videoId && this.el.src) {
      this.seek(startAtSec);
      return;
    }
    this.currentId = videoId;
    const apply = (src: string) => {
      if (this.currentId !== videoId) return; // a newer load() won
      if (this.objectUrl && this.objectUrl !== src) URL.revokeObjectURL(this.objectUrl);
      this.objectUrl = src.startsWith('blob:') ? src : null;
      this.el.src = src;
      if (startAtSec > 0) {
        this.el.addEventListener('loadedmetadata', () => (this.el.currentTime = startAtSec), { once: true });
      }
      this.el.load();
    };
    const local = this.offline?.(videoId) ?? null;
    if (!local) {
      this.loading = null;
      return apply(streamUrl(videoId, this.format));
    }
    const loading: Promise<void> = local.then(
      (blob) => apply(blob ? URL.createObjectURL(blob) : streamUrl(videoId, this.format)),
      () => apply(streamUrl(videoId, this.format)),
    );
    this.loading = loading;
    void loading.finally(() => {
      if (this.loading === loading) this.loading = null;
    });
  }

  /** Fetches the current song again after it failed, carrying on from where it was. */
  retry(): void {
    const id = this.currentId;
    if (!id) return;
    const at = this.el.currentTime;
    this.currentId = null;
    this.load(id, at);
    if (this.wantPlay) void this.play().catch(() => {});
  }

  unload(): void {
    this.wantPlay = false;
    this.currentId = null;
    this.el.pause();
    this.el.removeAttribute('src');
    this.el.load();
    if (this.objectUrl) URL.revokeObjectURL(this.objectUrl);
    this.objectUrl = null;
  }

  async play(): Promise<void> {
    this.ensureGraph();
    if (this.ctx?.state === 'suspended') void this.ctx.resume();
    this.wantPlay = true;
    if (this.loading) {
      await this.loading;
      if (!this.wantPlay) return; // paused while the song was loading
    }
    // Ease in from silence rather than cutting in (only when actually starting from a stop).
    const fade = this.el.paused && !!this.master && !!this.ctx;
    if (fade && this.master && this.ctx) {
      const g = this.master.gain;
      g.cancelScheduledValues(this.ctx.currentTime);
      g.setValueAtTime(0.0001, this.ctx.currentTime);
    }
    try {
      await this.el.play();
      if (fade) this.rampTo(1, 0.25);
    } catch (e) {
      if (fade) this.rampTo(1, 0);
      // AbortError just means a newer load() interrupted this play() — not a failure.
      if (!(e instanceof DOMException && e.name === 'AbortError')) throw e;
    }
  }

  private rampTo(value: number, seconds: number): void {
    if (!this.master || !this.ctx) return;
    const g = this.master.gain;
    const now = this.ctx.currentTime;
    g.cancelScheduledValues(now);
    g.setValueAtTime(Math.max(0.0001, g.value), now);
    if (seconds <= 0) g.setValueAtTime(value, now);
    else g.linearRampToValueAtTime(value, now + seconds);
  }

  /** Slowly fades to silence, pauses, then restores the volume (used by the sleep timer). */
  async fadeOutAndPause(seconds = 8): Promise<void> {
    if (this.master) {
      this.rampTo(0.0001, seconds);
      await new Promise((r) => setTimeout(r, seconds * 1000));
    } else {
      // No Web Audio (iOS): step the element volume where the browser allows it.
      const start = this.el.volume;
      const steps = 20;
      for (let i = 1; i <= steps; i++) {
        await new Promise((r) => setTimeout(r, (seconds * 1000) / steps));
        this.el.volume = start * (1 - i / steps);
      }
      this.pause();
      this.el.volume = start;
      return;
    }
    this.pause();
    this.rampTo(1, 0);
  }

  pause(): void {
    this.wantPlay = false;
    this.el.pause();
  }

  seek(sec: number): void {
    const d = this.duration;
    this.el.currentTime = Math.max(0, d ? Math.min(sec, d - 0.25) : sec);
  }

  setRate(rate: number): void {
    if (this.el.playbackRate !== rate) this.el.playbackRate = rate;
  }

  getAnalyser(): AnalyserNode | null {
    return this.analyser;
  }

  on(event: EngineEvent, cb: () => void): () => void {
    this.el.addEventListener(event, cb);
    return () => this.el.removeEventListener(event, cb);
  }

  getEq(): EqSettings {
    return { gains: [...this.eq.gains], compressor: this.eq.compressor };
  }

  /** Gains in dB (−12…+12), one per band. Applied smoothly to avoid clicks. */
  setEq(next: EqSettings): void {
    const changedCompressor = next.compressor !== this.eq.compressor;
    this.eq = { gains: next.gains.map((g) => Math.max(-12, Math.min(12, g))), compressor: next.compressor };
    localStorage.setItem(EQ_KEY, JSON.stringify(this.eq));
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.filters.forEach((f, i) => f.gain.setTargetAtTime(this.eq.gains[i] ?? 0, t, 0.05));
    if (changedCompressor) this.wireOutput();
  }

  /** Created lazily on the first play (needs a user gesture): source → 5×EQ → [compressor] → analyser → out. */
  private ensureGraph(): void {
    if (this.ctx || !this.supportsEffects) return;
    try {
      const ctx = new AudioContext({ latencyHint: 'playback' });
      this.ctx = ctx;
      const src = ctx.createMediaElementSource(this.el);
      this.filters = EQ_BANDS.map((b, i) => {
        const f = ctx.createBiquadFilter();
        f.type = b.type;
        f.frequency.value = b.freq;
        if (b.type === 'peaking') f.Q.value = 1;
        f.gain.value = this.eq.gains[i] ?? 0;
        return f;
      });
      this.compressor = ctx.createDynamicsCompressor();
      // Gentle "late night" levelling: tames peaks, lifts quiet parts.
      this.compressor.threshold.value = -24;
      this.compressor.knee.value = 24;
      this.compressor.ratio.value = 3;
      this.compressor.attack.value = 0.01;
      this.compressor.release.value = 0.25;
      this.analyser = ctx.createAnalyser();
      this.analyser.fftSize = 256;
      this.analyser.smoothingTimeConstant = 0.8;
      let node: AudioNode = src;
      for (const f of this.filters) {
        node.connect(f);
        node = f;
      }
      this.master = ctx.createGain();
      this.analyser.connect(this.master);
      this.master.connect(ctx.destination);
      this.wireOutput();
    } catch {
      this.ctx = null;
      this.analyser = null;
    }
  }

  /** Routes the last EQ band through the compressor only when it's switched on. */
  private wireOutput(): void {
    const last = this.filters[this.filters.length - 1];
    if (!last || !this.analyser || !this.compressor) return;
    last.disconnect();
    this.compressor.disconnect();
    if (this.eq.compressor) {
      last.connect(this.compressor);
      this.compressor.connect(this.analyser);
    } else {
      last.connect(this.analyser);
    }
  }
}

export const audioEngine = new AudioEngine();
