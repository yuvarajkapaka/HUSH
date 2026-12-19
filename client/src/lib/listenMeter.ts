/**
 * Adds up how much music was actually heard, from the player's position over time. Skips, seeks, pauses
 * and buffering add nothing; a replay or repeat counts again. Pure, so it can be tested on its own.
 */
export class ListenMeter {
  private last: { pos: number; at: number } | null = null;
  private total = 0;

  /** Starts measuring from here without counting the jump (song start, seek, resume). */
  anchor(pos: number, nowMs: number): void {
    this.last = { pos, at: nowMs };
  }

  /** Playback has moved on to `pos`. Music can't be heard faster than time passes, so a jump we missed isn't counted. */
  advance(pos: number, nowMs: number): void {
    if (this.last) {
      const moved = pos - this.last.pos;
      const passed = (nowMs - this.last.at) / 1000;
      // The slack covers timer jitter and a Jam's ±3% catch-up speed.
      if (moved > 0) this.total += Math.min(moved, passed * 1.05 + 0.25);
    }
    this.last = { pos, at: nowMs };
  }

  /** The song was unloaded. */
  stop(): void {
    this.last = null;
  }

  /** Seconds heard since the last take(). */
  take(): number {
    const t = this.total;
    this.total = 0;
    return t;
  }

  get pending(): number {
    return this.total;
  }
}
