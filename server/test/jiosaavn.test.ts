import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bareTitle, creditsOf, widerQueries, withoutRemaster } from '../src/sources/jiosaavn.ts';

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

test('a title that finds nothing is searched again without its brackets', () => {
  const wider = (title: string, artist: string) => widerQueries({ title, artist, durationSec: 200 });
  assert.deepEqual(wider('Save Your Tears ((Remix) Bonus Track)', 'The Weeknd, Ariana Grande'), ['Save Your Tears The Weeknd', 'Save Your Tears']);
  assert.deepEqual(wider('Uyire En Uyire', 'Anuradha Sriram'), ['Uyire En Uyire']);
});

test('a cover is not credited to the original writer, but Indian songs keep their composer', () => {
  assert.equal(creditsOf('english', [{ name: 'Boney M.' }], [{ name: 'José Feliciano', role: 'music' }]), 'Boney M.');
  assert.equal(creditsOf('tamil', [{ name: 'S. Janaki' }], [{ name: 'Ilaiyaraaja', role: 'music' }, { name: 'Vaali', role: 'lyricist' }]), 'S. Janaki, Ilaiyaraaja');
});

test('a remaster counts as the same recording, a live take does not', () => {
  assert.equal(withoutRemaster('Please Come Home for Christmas (2013 Remaster)'), 'Please Come Home for Christmas');
  assert.equal(withoutRemaster('Bohemian Rhapsody [Remastered 2011]'), 'Bohemian Rhapsody');
  assert.equal(withoutRemaster('Hotel California (Live; 2013 Remaster)'), 'Hotel California (Live; 2013 Remaster)');
});
