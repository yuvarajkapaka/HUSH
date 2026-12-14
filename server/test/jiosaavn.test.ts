import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bareTitle } from '../src/sources/jiosaavn.ts';

const t = (title: string, artist: string) => bareTitle({ title, artist, durationSec: 200 });

test('video-title noise is stripped before searching JioSaavn', () => {
  assert.equal(t('Rick Astley - Never Gonna Give You Up (Official Video) (4K Remaster)', 'Rick Astley'), 'Never Gonna Give You Up');
  assert.equal(t('Kesariya (From "Brahmastra")', 'Arijit Singh'), 'Kesariya');
  assert.equal(t('Arabic Kuthu - Halamithi Habibo (From "Beast")', 'Anirudh Ravichander'), 'Arabic Kuthu');
  assert.equal(t('Shape of You [Official Lyric Video]', 'Ed Sheeran'), 'Shape of You');
  assert.equal(t('Calm Down (feat. Selena Gomez)', 'Rema'), 'Calm Down');
});

test('variant words stay, so a remix never matches the original', () => {
  assert.equal(t('Kesariya (Lofi Flip)', 'VIBIE'), 'Kesariya (Lofi Flip)');
  assert.equal(t('Tum Hi Ho (Unplugged)', 'Arijit Singh'), 'Tum Hi Ho (Unplugged)');
});
