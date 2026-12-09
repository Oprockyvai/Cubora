import test from 'node:test';
import assert from 'node:assert/strict';
import { CLAIM_WINDOW_NOTE, cleanQuarkCode, describeHold } from './quarkCode';

test('cleanQuarkCode keeps a pasted "ABCD-EFGH" intact', () => {
  assert.equal(cleanQuarkCode('ABCD-EFGH'), 'ABCDEFGH');
  assert.equal(cleanQuarkCode('abcd-efgh'), 'ABCDEFGH');
  assert.equal(cleanQuarkCode('abcd efgh'), 'ABCDEFGH');
  assert.equal(cleanQuarkCode(' ABCD-EFGH '), 'ABCDEFGH');
  assert.equal(cleanQuarkCode('ABCD\u2013EFGH'), 'ABCDEFGH', 'en dash');
  assert.equal(cleanQuarkCode('ABCD\u00a0EFGH\n'), 'ABCDEFGH', 'non-breaking space and newline');
});

test('cleanQuarkCode limits to 8 characters and handles empty input', () => {
  assert.equal(cleanQuarkCode('ABCD-EFGH-JK'), 'ABCDEFGH');
  assert.equal(cleanQuarkCode(''), '');
  assert.equal(cleanQuarkCode('--- ---'), '');
  assert.equal(cleanQuarkCode('AB'), 'AB');
});

test('cleanQuarkCode only strips: look-alike characters are not rewritten', () => {
  assert.equal(cleanQuarkCode('ABCO-0EFG'), 'ABCO0EFG');
  assert.equal(cleanQuarkCode('IL1-0OZ2'), 'IL10OZ2');
  assert.equal(cleanQuarkCode('AB@#CD$%'), 'ABCD');
});

test('typing one character at a time builds the same code as pasting', () => {
  let v = '';
  for (const ch of 'abcd-efgh') v = cleanQuarkCode(v + ch);
  assert.equal(v, 'ABCDEFGH');
  // a 9th character typed after a full code changes nothing
  assert.equal(cleanQuarkCode(v + 'x'), 'ABCDEFGH');
});

test('describeHold shows a number only when it is known and valid', () => {
  assert.equal(describeHold(24), 'Rewards unlock 24 hours after you reach a level.');
  assert.equal(describeHold(1), 'Rewards unlock 1 hour after you reach a level.');
  assert.equal(describeHold(72), 'Rewards unlock 3 days after you reach a level.');
  assert.equal(describeHold(36), 'Rewards unlock 36 hours after you reach a level.');
  assert.equal(describeHold(0), 'Rewards unlock as soon as you reach a level.');
  for (const bad of [null, Number.NaN, -3, Number.POSITIVE_INFINITY]) {
    const s = describeHold(bad as number | null);
    assert.equal(s, 'Rewards unlock after a waiting period once you reach a level.');
    assert.ok(!/\d/.test(s));
  }
});

test('the claim-window note never quotes a number of days', () => {
  assert.ok(!/\d/.test(CLAIM_WINDOW_NOTE));
  assert.ok(CLAIM_WINDOW_NOTE.includes('QUARK app shows the exact date'));
});
