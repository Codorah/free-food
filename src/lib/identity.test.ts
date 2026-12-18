import { test } from 'node:test';
import assert from 'node:assert/strict';
import { docLabel, fitWithin } from './identity.ts';

test('a big phone photo is scaled down, keeping its shape', () => {
  assert.deepEqual(fitWithin(4000, 3000, 1600), { width: 1600, height: 1200 });
  assert.deepEqual(fitWithin(3000, 4000, 1600), { width: 1200, height: 1600 });
});

test('a small photo is never enlarged', () => {
  assert.deepEqual(fitWithin(800, 600, 1600), { width: 800, height: 600 });
});

test('document labels', () => {
  assert.equal(docLabel('cni'), "Carte nationale d'identité");
  assert.equal(docLabel('???'), 'Pièce');
});
