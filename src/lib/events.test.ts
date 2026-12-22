import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CATEGORIES, categoryOf, isWebLink, nowBadge, rankToday, registrationOf, splitFeed, toLink } from './events.ts';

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

test('« Mariage » ne fait plus partie des catégories ; les anciens mariages passent en Fête', () => {
  assert.ok(!CATEGORIES.some((c) => (c.id as string) === 'mariage'));
  assert.equal(categoryOf('Mariage').id, 'fete');
  assert.equal(categoryOf('Dot de Kafui').id, 'fete');
  assert.equal(categoryOf('Event tech').id, 'tech');
});

test('registrationOf : entrée libre, inscription ouverte, inscriptions closes', () => {
  const base = { date: '2026-12-20', time: '18:00' };
  assert.equal(registrationOf({ ...base, registration_required: 0 }, now), null);
  const open = registrationOf({ ...base, registration_required: 1, registration_url: 'https://forms.gle/x', registration_deadline: '2026-12-18' }, now);
  assert.deepEqual(open, { url: 'https://forms.gle/x', info: null, closed: false, deadline: 'ven. 18 déc.' });
  // La date limite est incluse : le 18 au soir on peut encore s'inscrire.
  assert.equal(registrationOf({ ...base, registration_required: 1, registration_info: 'Sur place', registration_deadline: '2026-12-18' }, new Date(2026, 11, 18, 23, 0))!.closed, false);
  assert.equal(registrationOf({ ...base, registration_required: 1, registration_info: 'Sur place', registration_deadline: '2026-12-16' }, now)!.closed, true);
  assert.equal(registrationOf({ ...base, registration_required: true, registration_info: 'Sur place' }, now)!.deadline, null);
});

test('toLink / isWebLink : on complète les liens tapés sans https, on refuse le reste', () => {
  assert.equal(toLink(' forms.gle/abc '), 'https://forms.gle/abc');
  assert.equal(toLink('wa.me/22890000000'), 'https://wa.me/22890000000');
  assert.equal(toLink('https://lu.ma/x'), 'https://lu.ma/x');
  assert.equal(toLink('javascript:alert(1)'), 'javascript:alert(1)');
  assert.equal(toLink('Envoie un SMS'), 'Envoie un SMS');
  assert.ok(isWebLink(toLink('forms.gle/abc')));
  assert.ok(!isWebLink('javascript:alert(1)'));
  assert.ok(!isWebLink('Envoie un SMS'));
  assert.ok(!isWebLink('https://'));
});

test('friendlyError: the server’s sentence is kept, technical errors get the fallback', async () => {
  const { friendlyError } = await import('./errors.ts');
  assert.equal(friendlyError(new Error('Doucement ! Réessaie dans une minute.'), 'x'), 'Doucement ! Réessaie dans une minute.');
  assert.equal(friendlyError(new Error('Failed to fetch'), 'Pas de réseau'), 'Pas de réseau');
  assert.equal(friendlyError(new Error('Erreur 502'), 'Réessaie'), 'Réessaie');
  assert.equal(friendlyError(new Error('Internal Server Error'), 'Réessaie'), 'Réessaie');
});
