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

test('generated codes are readable and different every time', async () => {
  const { generateCode } = await import('../src/lib/invite.ts');
  const codes = new Set(Array.from({ length: 200 }, generateCode));
  assert.equal(codes.size, 200);
  for (const c of codes) assert.match(c, /^[A-HJKMNP-Z2-9]{4}-[A-HJKMNP-Z2-9]{4}-[A-HJKMNP-Z2-9]{4}$/);
});

test('typing a code ignores case, spaces and dashes', async () => {
  const { normalizeCode } = await import('../src/lib/invite.ts');
  assert.equal(normalizeCode(' k7qm x2pd-r9tw '), 'K7QMX2PDR9TW');
  assert.equal(normalizeCode('K7QM-X2PD-R9TW'), normalizeCode('k7qmx2pdr9tw'));
});
