import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PALETTES, TEMPLATES, fitLines } from './posterTemplates.ts';

// Every letter is half the font size wide: easy to reason about.
const measure = (t: string, size: number) => t.length * size * 0.5;

test('fitLines: a short title stays big, on one line', () => {
  const r = fitLines(measure, 'DevFest', 1000, 2, 90, 50);
  assert.deepEqual(r, { lines: ['DevFest'], size: 90 });
});

test('fitLines: a long title wraps, then shrinks to fit the lines allowed', () => {
  const title = 'Grand buffet de fin d’année du quartier Bè Kpota';
  const r = fitLines(measure, title, 600, 2, 90, 40);
  assert.ok(r.lines.length <= 2);
  assert.ok(r.size < 90 && r.size >= 40);
  assert.equal(r.lines.join(' '), title);
  for (const l of r.lines) assert.ok(measure(l, r.size) <= 600, l);
});

test('fitLines: far too long → cut with « … », never wider than the box', () => {
  const r = fitLines(measure, 'mot '.repeat(80), 300, 2, 60, 40);
  assert.equal(r.size, 40);
  assert.equal(r.lines.length, 2);
  assert.ok(r.lines[1].endsWith('…'));
  for (const l of r.lines) assert.ok(measure(l, 40) <= 300, l);
});

test('templates and palettes: unique ids, colours as #rrggbb (alpha is appended to them)', () => {
  assert.equal(new Set(TEMPLATES.map((t) => t.id)).size, TEMPLATES.length);
  assert.ok(TEMPLATES.length >= 6);
  for (const p of PALETTES) for (const c of [p.main, p.soft, p.deep]) assert.match(c, /^#[0-9a-f]{6}$/, `${p.id} ${c}`);
});
