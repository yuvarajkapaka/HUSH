import assert from 'node:assert/strict';
import { test } from 'node:test';
import { safeNext } from '../src/lib/invite.ts';

test('same-site paths are kept', () => {
  assert.equal(safeNext('/jam/ABCDEF'), '/jam/ABCDEF');
  assert.equal(safeNext('/playlist/x?y=1'), '/playlist/x?y=1');
});

test('anything that could leave the site goes home instead', () => {
  for (const bad of ['//evil.example', '/\\evil.example', 'https://evil.example', 'evil', '', null, 42, '/invite?next=//x']) {
    assert.equal(safeNext(bad), '/', String(bad));
  }
});
