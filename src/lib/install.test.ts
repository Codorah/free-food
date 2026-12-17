import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installOffer, isIos, SNOOZE_MS } from './install.ts';

const NOW = 1_800_000_000_000;
const base = { standalone: false, ios: false, canPrompt: false, dismissedAt: null as number | null, now: NOW };

test('installOffer: Android/Chrome with a deferred prompt offers the button', () => {
  assert.equal(installOffer({ ...base, canPrompt: true }), 'prompt');
});

test('installOffer: iPhone has no prompt event, so show the instructions', () => {
  assert.equal(installOffer({ ...base, ios: true }), 'ios');
});

test('installOffer: nothing once installed (opened from the home screen)', () => {
  assert.equal(installOffer({ ...base, standalone: true, canPrompt: true }), null);
  assert.equal(installOffer({ ...base, standalone: true, ios: true }), null);
});

test('installOffer: browsers that cannot install get nothing', () => {
  assert.equal(installOffer(base), null);
});

test('installOffer: « Plus tard » hides it for 3 days, then it comes back', () => {
  assert.equal(SNOOZE_MS, 3 * 24 * 60 * 60 * 1000);
  assert.equal(installOffer({ ...base, canPrompt: true, dismissedAt: NOW - SNOOZE_MS + 1000 }), null);
  assert.equal(installOffer({ ...base, canPrompt: true, dismissedAt: NOW - SNOOZE_MS - 1000 }), 'prompt');
});

test('isIos: iPhone and iPad (incl. iPadOS desktop UA), not Android', () => {
  assert.equal(isIos('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Safari/604.1', 5), true);
  assert.equal(isIos('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15', 5), true);
  assert.equal(isIos('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15', 0), false);
  assert.equal(isIos('Mozilla/5.0 (Linux; Android 14; Pixel 8) Chrome/120 Mobile Safari/537.36', 5), false);
});
