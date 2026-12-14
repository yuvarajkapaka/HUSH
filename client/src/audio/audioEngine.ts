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

/** Wraps the single <audio> element, its Web Audio analyser, and format negotiation. */
class AudioEngine {
  readonly el: HTMLAudioElement;
  readonly format: AudioFormat;
  private ctx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private currentId: string | null = null;

  constructor() {
    this.el = new Audio();
    this.el.preload = 'auto';
    this.el.crossOrigin = 'anonymous';
    // Opus (WebM) is the best quality YouTube offers; fall back to AAC where it's unsupported.
    this.format = this.el.canPlayType('audio/webm; codecs="opus"') ? 'opus' : 'm4a';
    // Keep pitch natural when Jam nudges the rate by ±3%.
    this.el.preservesPitch = true;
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

  load(videoId: string, startAtSec = 0): void {
    if (this.currentId === videoId && this.el.src) {
      this.seek(startAtSec);
      return;
    }
    this.currentId = videoId;
    this.el.src = streamUrl(videoId, this.format);
    if (startAtSec > 0) {
      const onMeta = () => {
        this.el.currentTime = startAtSec;
      };
      this.el.addEventListener('loadedmetadata', onMeta, { once: true });
    }
    this.el.load();
  }

  unload(): void {
    this.currentId = null;
    this.el.pause();
    this.el.removeAttribute('src');
    this.el.load();
  }

  async play(): Promise<void> {
    this.ensureGraph();
    if (this.ctx?.state === 'suspended') void this.ctx.resume();
    try {
      await this.el.play();
    } catch (e) {
      // AbortError just means a newer load() interrupted this play() — not a failure.
      if (!(e instanceof DOMException && e.name === 'AbortError')) throw e;
    }
  }

  pause(): void {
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

  /** Created lazily on the first play (needs a user gesture). */
  private ensureGraph(): void {
    if (this.ctx || isIOS || typeof AudioContext === 'undefined') return;
    try {
      this.ctx = new AudioContext({ latencyHint: 'playback' });
      const src = this.ctx.createMediaElementSource(this.el);
      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 256;
      this.analyser.smoothingTimeConstant = 0.8;
      src.connect(this.analyser);
      this.analyser.connect(this.ctx.destination);
    } catch {
      this.ctx = null;
      this.analyser = null;
    }
  }
}

export const audioEngine = new AudioEngine();
