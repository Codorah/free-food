import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { BRAND, SLIDES, WELCOME_PHOTO } from './brand.ts';

const photos = [WELCOME_PHOTO, ...SLIDES.map((s) => s.photo)];

test('les photos existent, ont un texte alternatif et un point focal valide', () => {
  for (const p of photos) {
    assert.ok(fs.existsSync(`public${p.src}`), `${p.src} manque dans public/`);
    assert.ok(p.alt.trim().length > 0, `${p.src} sans texte alternatif`);
    assert.match(p.focus, /^\d{1,3}% \d{1,3}%$/);
    assert.ok(!p.src.includes('event_wedding'), 'plus de photo de mariage');
  }
});

test("l'onboarding garde ses 3 écrans et la marque sa phrase", () => {
  assert.deepEqual(SLIDES.map((s) => s.title), ['Découvre', 'Participe', 'Partage']);
  assert.equal(BRAND.tagline, 'Un plat, plein de cuillères.');
  assert.equal(BRAND.colors.brique, '#a73300');
});
