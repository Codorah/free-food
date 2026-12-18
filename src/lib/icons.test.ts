import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const BOWL = 'M38 140 H218'; // the shared dish of the « plat commun » symbol

test("l'icône du site et l'app installée montrent le plat commun", () => {
  assert.ok(fs.readFileSync('public/favicon.svg', 'utf8').includes(BOWL));
  assert.ok(fs.readFileSync('public/pwa-512x512.svg', 'utf8').includes(BOWL));
});

test('Android reçoit une icône « maskable » à part, pleine page', () => {
  const config = fs.readFileSync('vite.config.ts', 'utf8');
  const maskable = [...config.matchAll(/\{[^{}]*purpose: 'maskable'[^{}]*\}/g)].map((m) => m[0]);
  assert.equal(maskable.length, 1);
  assert.match(maskable[0], /pwa-maskable-512x512\.png/);
  assert.ok(fs.existsSync('public/pwa-maskable-512x512.png'));
});

test('la police Fredoka est chargée', () => {
  assert.match(fs.readFileSync('index.html', 'utf8'), /family=Fredoka/);
});
