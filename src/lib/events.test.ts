import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nowBadge, rankToday, splitFeed } from './events.ts';

const now = new Date(2026, 11, 17, 18, 0);
const at = (time: string | null) => ({ date: '2026-12-17', time });

test('nowBadge : en cours, plus tôt, bientôt', () => {
  assert.deepEqual(nowBadge(at('18:00'), now), { label: 'En cours', live: true });
  assert.equal(nowBadge(at('16:30'), now).label, 'En cours');
  assert.deepEqual(nowBadge(at('14:59'), now), { label: "Plus tôt aujourd'hui", live: false });
  assert.equal(nowBadge(at('18:45'), now).label, 'Dans 45 min');
  assert.equal(nowBadge(at('20:10'), now).label, 'Dans 2 h');
});

test('nowBadge : sans heure = 12h00', () => {
  assert.equal(nowBadge(at(null), now).label, "Plus tôt aujourd'hui");
});

test("splitFeed : aujourd'hui puis jours suivants, sans doublon", () => {
  const events = [
    { id: 1, date: '2026-12-17', time: '17:00' },
    { id: 2, date: '2026-12-17', time: '20:00' },
    { id: 3, date: '2026-12-18', time: '12:00' },
    { id: 4, date: '2026-12-19', time: '10:00' },
    { id: 5, date: '2026-12-19', time: '19:00' },
  ];
  const { today, later } = splitFeed(events, now);
  assert.equal(today.length, 2);
  assert.deepEqual(later.map((d) => d.label), ['Demain', 'Samedi 19 décembre']);
  assert.equal(later[1].items.length, 2);
  const ids = [...today, ...later.flatMap((d) => d.items)].map((e) => e.id);
  assert.equal(ids.length, 5);
  assert.equal(new Set(ids).size, 5);
});

test("rankToday : en cours d'abord, puis à venir, puis plus tôt (ordre stable)", () => {
  // Entrée triée par heure, comme le fournit applyFilters ; sans heure = 12h00.
  const events = [
    { id: 1, date: '2026-12-17', time: '09:00' },
    { id: 2, date: '2026-12-17', time: null },
    { id: 4, date: '2026-12-17', time: '17:30' },
    { id: 5, date: '2026-12-17', time: '19:00' },
    { id: 3, date: '2026-12-17', time: '20:00' },
  ];
  assert.deepEqual(rankToday(events, now).map((e) => e.id), [4, 5, 3, 1, 2]);
  assert.equal(events[0].id, 1); // pas de mutation de l'entrée
});

test('nowBadge : limites exactes', () => {
  assert.equal(nowBadge(at('19:00'), now).label, 'Dans 1 h'); // exactement 60 min
  assert.equal(nowBadge(at('18:59'), now).label, 'Dans 59 min');
  assert.deepEqual(nowBadge(at('15:00'), now), { label: "Plus tôt aujourd'hui", live: false }); // exactement -180 min
  assert.equal(nowBadge(at('15:01'), now).label, 'En cours');
});

test('splitFeed : sans heure va dans « aujourd’hui », « Demain » franchit la fin du mois', () => {
  const { today } = splitFeed([{ id: 1, date: '2026-12-17', time: null }], now);
  assert.equal(today.length, 1);
  const endOfMonth = new Date(2026, 11, 31, 10, 0);
  const { later } = splitFeed([{ id: 2, date: '2027-01-01', time: '12:00' }], endOfMonth);
  assert.deepEqual(later.map((d) => d.label), ['Demain']);
});
