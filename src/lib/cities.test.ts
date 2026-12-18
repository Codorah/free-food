import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CITIES, cityById, cityOf, placeName, whereLabel } from './cities.ts';

test('cities: the 13 big towns of Togo, Lomé first, each with a position in Togo', () => {
  assert.equal(CITIES.length, 13);
  assert.equal(CITIES[0].name, 'Lomé');
  for (const c of CITIES) {
    assert.ok(c.lat > 6 && c.lat < 11.2 && c.lng > -0.2 && c.lng < 1.9, c.name);
  }
  assert.deepEqual(
    CITIES.map((c) => c.name),
    ['Lomé', 'Tsévié', 'Aného', 'Kpalimé', 'Atakpamé', 'Notsé', 'Sokodé', 'Tchamba', 'Bassar', 'Kara', 'Niamtougou', 'Mango', 'Dapaong'],
  );
  assert.equal(cityById('kara')?.name, 'Kara');
  assert.equal(cityById('nope'), undefined);
});

test('cities: nearest town of a position', () => {
  assert.equal(cityOf({ lat: 6.15, lng: 1.215 }).name, 'Lomé'); // Tokoin
  assert.equal(cityOf({ lat: 9.56, lng: 1.19 }).name, 'Kara');
  assert.equal(cityOf({ lat: 10.86, lng: 0.21 }).name, 'Dapaong');
  assert.equal(cityOf({ lat: 6.9, lng: 0.64 }).name, 'Kpalimé');
});

test('cities: place name: Lomé neighbourhood, then town, then « près de »', () => {
  assert.equal(placeName({ lat: 6.15, lng: 1.215 }), 'Tokoin, Lomé');
  assert.equal(placeName({ lat: 9.55, lng: 1.19 }), 'Kara');
  assert.equal(placeName({ lat: 8.3, lng: 1.0 }), 'Près de Sokodé');
});

test('cities: an event in another town says which one', () => {
  const lome = { lat: 6.1375, lng: 1.2123 };
  const kara = { latitude: 9.55, longitude: 1.19 };
  const tokoin = { latitude: 6.15, longitude: 1.215 };
  assert.match(whereLabel(kara, lome)!, /^Kara · \d+ km$/);
  assert.match(whereLabel(tokoin, lome)!, /^\d/); // same town: just the distance
  assert.equal(whereLabel({ latitude: null, longitude: null }, lome), null);
});

test('cities: searching a town finds its events, even when the address does not name it', async () => {
  const { applyFilters, DEFAULT_FILTERS } = await import('./events.ts');
  const base = { id: 1, name: 'Buffet', location: 'Grand marché', date: '2099-01-10', time: '12:00', type: 'Fête', food_certainty: 'confirmed', description: null };
  const events = [
    { ...base, id: 1, latitude: 9.55, longitude: 1.19 }, // Kara
    { ...base, id: 2, latitude: 6.15, longitude: 1.215 }, // Lomé
  ] as never[];
  const from = { lat: 6.1375, lng: 1.2123 };
  const found = applyFilters(events, { ...DEFAULT_FILTERS, search: 'kara' }, from, new Date('2099-01-01')) as { id: number }[];
  assert.deepEqual(found.map((e) => e.id), [1]);
  const lome = applyFilters(events, { ...DEFAULT_FILTERS, search: 'Lomé' }, from, new Date('2099-01-01')) as { id: number }[];
  assert.deepEqual(lome.map((e) => e.id), [2]);
});
