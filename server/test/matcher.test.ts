import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Track } from '@hush/shared';
import { MIN_SCORE, scoreCandidate } from '../src/sources/matcher.ts';

const sp = (title: string, artist: string, durationSec: number): Track => ({
  videoId: '',
  spotifyId: 'x'.repeat(22),
  title,
  artist,
  album: null,
  thumbnailUrl: '',
  durationSec,
});
const yt = (title: string, artist: string, durationSec: number): Track => ({
  videoId: 'abcdefghijk',
  title,
  artist,
  album: null,
  thumbnailUrl: '',
  durationSec,
});

test('the same recording matches', () => {
  const s = scoreCandidate(sp('Blinding Lights', 'The Weeknd', 200), yt('Blinding Lights', 'The Weeknd', 202));
  assert.ok(s >= MIN_SCORE, `score ${s}`);
});

test('soundtrack suffixes and featured artists still match', () => {
  const s = scoreCandidate(
    sp('Kesariya (From "Brahmastra")', 'Pritam, Arijit Singh, Amitabh Bhattacharya', 268),
    yt('Kesariya (From "Brahmastra")', 'Pritam, Arijit Singh', 269),
  );
  assert.ok(s >= MIN_SCORE, `score ${s}`);
});

test('a different length is rejected (likely another version)', () => {
  assert.equal(scoreCandidate(sp('Blinding Lights', 'The Weeknd', 200), yt('Blinding Lights', 'The Weeknd', 260)), 0);
});

test('covers, live versions and remixes are rejected', () => {
  const orig = sp('Blinding Lights', 'The Weeknd', 200);
  for (const title of ['Blinding Lights (Live)', 'Blinding Lights - Remix', 'Blinding Lights (Cover)', 'Blinding Lights (Slowed + Reverb)']) {
    assert.ok(scoreCandidate(orig, yt(title, 'The Weeknd', 201)) < MIN_SCORE, title);
  }
});

test('a different song by the same artist is rejected', () => {
  assert.ok(scoreCandidate(sp('Blinding Lights', 'The Weeknd', 200), yt('Save Your Tears', 'The Weeknd', 200)) < MIN_SCORE);
});
