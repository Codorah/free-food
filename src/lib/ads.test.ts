import { test } from 'node:test';
import assert from 'node:assert/strict';
import { adAfter, AD_EVERY } from './ads.ts';

test('adAfter: one slot after every 4th event', () => {
  assert.equal(AD_EVERY, 4);
  const shown = Array.from({ length: 10 }, (_, i) => i).filter((i) => adAfter(i, 10));
  assert.deepEqual(shown, [3, 7]);
});

test('adAfter: never as the very last item of the list', () => {
  assert.equal(adAfter(3, 4), false);
  assert.equal(adAfter(7, 8), false);
  assert.equal(adAfter(3, 5), true);
});

test('adAfter: short lists get no ad', () => {
  assert.deepEqual([0, 1, 2].filter((i) => adAfter(i, 3)), []);
});
