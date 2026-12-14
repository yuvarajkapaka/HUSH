import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseRange } from '../src/cache/range.ts';

test('no header means the whole file', () => {
  assert.equal(parseRange(undefined, 1000), null);
});

test('normal, open-ended and suffix ranges', () => {
  assert.deepEqual(parseRange('bytes=0-99', 1000), { start: 0, end: 99 });
  assert.deepEqual(parseRange('bytes=500-', 1000), { start: 500, end: 999 });
  assert.deepEqual(parseRange('bytes=-100', 1000), { start: 900, end: 999 });
});

test('end past the file is clamped', () => {
  assert.deepEqual(parseRange('bytes=900-5000', 1000), { start: 900, end: 999 });
});

test('unsatisfiable ranges are rejected', () => {
  assert.equal(parseRange('bytes=1000-', 1000), 'invalid');
  assert.equal(parseRange('bytes=50-10', 1000), 'invalid');
  assert.equal(parseRange('bytes=-0', 1000), 'invalid');
});

test('only the first of several ranges is used; junk is ignored', () => {
  assert.deepEqual(parseRange('bytes=0-9, 20-29', 1000), { start: 0, end: 9 });
  assert.equal(parseRange('items=0-9', 1000), null);
});
