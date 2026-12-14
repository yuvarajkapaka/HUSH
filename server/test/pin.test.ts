import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkPin, hashPin, nameKeyOf, parsePin } from '../src/lib/pin.ts';

test('a PIN checks against its own hash only', async () => {
  const h = await hashPin('4821');
  assert.match(h, /^scrypt\$[\w-]+\$[\w-]+$/);
  assert.equal(await checkPin('4821', h), true);
  assert.equal(await checkPin('4822', h), false);
  assert.notEqual(await hashPin('4821'), h, 'salted: same PIN, different hash');
  assert.equal(await checkPin('4821', null), false);
});

test('PINs are 4 to 6 digits', () => {
  for (const ok of ['1234', '123456']) assert.equal(parsePin(ok), ok);
  for (const bad of ['123', '1234567', '12a4', '', 1234, null]) assert.throws(() => parsePin(bad));
});

test('names match regardless of case and spacing', () => {
  assert.equal(nameKeyOf('  Yuva   Raj '), nameKeyOf('yuva raj'));
});
