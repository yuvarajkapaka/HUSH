import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseLrc } from '../src/routes/lyrics.ts';

test('timestamps become milliseconds, in order', () => {
  const lines = parseLrc('[00:12.50] second\n[00:01.00] first\n[01:02.03] third');
  assert.deepEqual(lines, [
    { timeMs: 1000, text: 'first' },
    { timeMs: 12500, text: 'second' },
    { timeMs: 62030, text: 'third' },
  ]);
});

test('a line with several timestamps repeats; metadata tags are skipped', () => {
  const lines = parseLrc('[ar: Someone]\n[00:05.00][00:20.00] chorus\n[00:10.00]');
  assert.deepEqual(lines, [
    { timeMs: 5000, text: 'chorus' },
    { timeMs: 10000, text: '' },
    { timeMs: 20000, text: 'chorus' },
  ]);
});
