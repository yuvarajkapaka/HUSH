import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ListenMeter } from '../../client/src/lib/listenMeter.ts';

/** Plays from `pos` for `sec` seconds, ticking every `step`, starting at clock time `at` (s). Returns the end time. */
function play(m: ListenMeter, pos: number, sec: number, at: number, step = 0.25): number {
  m.anchor(pos, at * 1000);
  for (let t = step; t <= sec + 1e-9; t += step) m.advance(pos + t, (at + t) * 1000);
  return at + sec;
}
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 0.01, `${a} ≈ ${b}`);

test('a skipped song counts only what was heard', () => {
  const m = new ListenMeter();
  play(m, 0, 5, 0);
  m.stop();
  near(m.take(), 5);
});

test('seeking forward adds nothing; seeking back counts the replay', () => {
  const m = new ListenMeter();
  let t = play(m, 0, 10, 0);
  t = play(m, 200, 10, t);
  play(m, 0, 10, t);
  near(m.take(), 30);
});

test('pauses add nothing, however long', () => {
  const m = new ListenMeter();
  play(m, 0, 10, 0);
  m.advance(10, 3_600_000);
  play(m, 10, 10, 3600);
  near(m.take(), 20);
});

test('slow background ticks still count in full', () => {
  const m = new ListenMeter();
  play(m, 0, 180, 0, 60);
  near(m.take(), 180);
});

test('a jump with no seek event is capped by the time that passed', () => {
  const m = new ListenMeter();
  m.anchor(0, 0);
  m.advance(240, 1000);
  assert.ok(m.take() < 1.5);
});

test('take() starts the count again', () => {
  const m = new ListenMeter();
  play(m, 0, 3, 0);
  near(m.take(), 3);
  assert.equal(m.take(), 0);
});
