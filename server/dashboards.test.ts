import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import Database from 'better-sqlite3';
import express from 'express';
import { sqliteDb } from './db.ts';
import { registerApi } from './api.ts';
import { hashPassword } from './auth.ts';

// Fake admin for tests only. The real one is set in the server's environment, never in the repo.
const ADMIN_EMAIL = 'admin@example.test';
const ADMIN_PASSWORD = 'test-admin-pass';

let server: Server;
let base = '';
let admin = '';
let alice = '';
let bob = '';
let aliceId = '';
let bobId = '';

function send(method: string, p: string, body?: unknown, cookie = '', ip = '10.1.0.1') {
  return fetch(base + p, {
    method,
    headers: { 'Content-Type': 'application/json', cookie, 'x-forwarded-for': ip },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}
const cookieOf = (res: Response) => (res.headers.get('set-cookie') ?? '').split(';')[0];

async function signup(phone: string, pseudo: string) {
  const res = await send('POST', '/api/auth/signup', { phone, password: 'motdepasse1', pseudo, real_name: `${pseudo} Réel` });
  return { cookie: cookieOf(res), id: (await res.json()).id as string };
}
/** YYYY-MM-DD, `days` from today (UTC = Lomé time). */
const isoDay = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
const event = (name: string, date = isoDay(10)) => ({ name, location: 'Tokoin', latitude: 6.15, longitude: 1.21, date, time: '12:00', type: 'Fête', food_certainty: 'confirmed', description: 'Riz' });

before(async () => {
  const app = express();
  await registerApi(app, sqliteDb(new Database(':memory:')), os.tmpdir(), { adminEmail: 'Admin@Example.test', adminPasswordHash: await hashPassword(ADMIN_PASSWORD) });
  await new Promise<void>((r) => (server = app.listen(0, () => r())));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  ({ cookie: alice, id: aliceId } = await signup('95000001', 'Alice'));
  ({ cookie: bob, id: bobId } = await signup('95000002', 'Bob'));
});
after(() => server.close());

test('admin: wrong password → 401, right one (email in any case) → session', async () => {
  assert.equal((await send('POST', '/api/admin/login', { email: ADMIN_EMAIL, password: 'nope' })).status, 401);
  const res = await send('POST', '/api/admin/login', { email: '  ADMIN@example.test ', password: ADMIN_PASSWORD });
  assert.equal(res.status, 200);
  admin = cookieOf(res);
  assert.match(res.headers.get('set-cookie') ?? '', /HttpOnly/);
  assert.equal((await (await send('GET', '/api/admin/me', undefined, admin)).json()).email, ADMIN_EMAIL);
});

test('admin: pages refused without the admin session, even for a signed-in user', async () => {
  assert.equal((await send('GET', '/api/admin/stats')).status, 401);
  assert.equal((await send('GET', '/api/admin/stats', undefined, alice)).status, 401);
  assert.equal((await send('GET', '/api/admin/users', undefined, alice)).status, 401);
});

test('admin: stats, users with private details, verify a user', async () => {
  const stats = await (await send('GET', '/api/admin/stats', undefined, admin)).json();
  assert.equal(stats.users, 2);
  const users = await (await send('GET', '/api/admin/users', undefined, admin)).json();
  const a = users.find((u: { id: string }) => u.id === aliceId);
  assert.equal(a.real_name, 'Alice Réel');
  assert.equal(a.phone, '+22895000001');
  assert.equal((await send('PATCH', `/api/admin/users/${bobId}`, { verified: true }, admin)).status, 200);
  assert.equal((await (await send('GET', '/api/auth/me', undefined, bob)).json()).verified, true);
});

test('admin: reports listed and dismissed; event deleted with everything attached', async () => {
  const { id } = await (await send('POST', '/api/events', event('À supprimer'), bob)).json();
  await send('POST', `/api/events/${id}/join`, undefined, alice);
  await send('POST', `/api/events/${id}/comments`, { content: 'hello' }, alice);
  await send('POST', `/api/events/${id}/report`, { reason: 'Faux événement' }, alice);
  const reports = await (await send('GET', '/api/admin/reports', undefined, admin)).json();
  const r = reports.find((x: { target_type: string; target_id: number }) => x.target_type === 'event' && x.target_id === id);
  assert.deepEqual(r.reasons, ['Faux événement']);
  assert.equal(r.content, 'À supprimer');
  assert.equal((await send('DELETE', `/api/admin/events/${id}`, undefined, admin)).status, 200);
  assert.equal((await send('GET', `/api/events/${id}`)).status, 404);
  const after = await (await send('GET', '/api/admin/reports', undefined, admin)).json();
  assert.equal(after.some((x: { target_type: string; target_id: number }) => x.target_type === 'event' && x.target_id === id), false);
});

test('admin: put an event « à la une » for N days', async () => {
  const { id } = await (await send('POST', '/api/events', event('Mis en avant'), bob)).json();
  assert.equal((await send('POST', `/api/admin/events/${id}/feature`, { days: 3 }, admin)).status, 200);
  const list = await (await send('GET', '/api/events')).json();
  assert.equal(list.find((e: { id: number }) => e.id === id).featured, 1);
  await send('DELETE', `/api/admin/events/${id}/feature`, undefined, admin);
  assert.equal((await (await send('GET', '/api/events')).json()).find((e: { id: number }) => e.id === id).featured, 0);
});

test('organizer: request → admin approves → boost own event → admin validates payment → featured', async () => {
  assert.equal((await send('POST', '/api/organizer/request', { org_name: 'CUBE Lomé', kind: 'Event tech', contact: '90 00 00 00', message: 'Soirées démo' }, alice)).status, 201);
  assert.equal((await send('POST', '/api/organizer/request', { org_name: 'CUBE Lomé', kind: 'Event tech', contact: '90' }, alice)).status, 409);
  let me = await (await send('GET', '/api/organizer/me', undefined, alice)).json();
  assert.equal(me.role, 'user');
  assert.equal(me.request.status, 'pending');

  const { id: eventId } = await (await send('POST', '/api/events', event('Démo night'), alice)).json();
  assert.equal((await send('POST', '/api/organizer/boosts', { event_id: eventId, offer: 'boost' }, alice)).status, 403);

  const reqs = await (await send('GET', '/api/admin/organizer-requests', undefined, admin)).json();
  assert.equal(reqs[0].org_name, 'CUBE Lomé');
  assert.equal((await send('POST', `/api/admin/organizer-requests/${reqs[0].id}`, { status: 'approved' }, admin)).status, 200);

  me = await (await send('GET', '/api/organizer/me', undefined, alice)).json();
  assert.equal(me.role, 'organizer');
  assert.equal(me.events[0].name, 'Démo night');

  // Two different visitors: two views (the same one coming back would count once).
  await send('GET', `/api/events/${eventId}`, undefined, bob);
  const detail = await (await send('GET', `/api/events/${eventId}`)).json();
  assert.equal(detail.host_organizer, 1);
  assert.equal(detail.host_name, 'Alice');
  me = await (await send('GET', '/api/organizer/me', undefined, alice)).json();
  assert.ok(me.events[0].view_count >= 2);

  const { id: bobEvent } = await (await send('POST', '/api/events', event('Pas à Alice'), bob)).json();
  assert.equal((await send('POST', '/api/organizer/boosts', { event_id: bobEvent, offer: 'boost' }, alice)).status, 403);
  assert.equal((await send('POST', '/api/organizer/boosts', { event_id: eventId, offer: 'gratuit' }, alice)).status, 400);
  // Paying to put forward an event that is already over makes no sense: refused.
  const { id: pastEvent } = await (await send('POST', '/api/events', event('Hier soir', isoDay(-1)), alice)).json();
  const late = await send('POST', '/api/organizer/boosts', { event_id: pastEvent, offer: 'boost' }, alice);
  assert.equal(late.status, 409);
  assert.match((await late.json()).error, /déjà passé/);
  // The alert needs the town that will hear about it.
  const noTown = await send('POST', '/api/organizer/boosts', { event_id: eventId, offer: 'boost_alert' }, alice);
  assert.equal(noTown.status, 400);
  // « + 1 affiche » costs 500 F more, and the poster credit arrives with the validation.
  const boost = await (await send('POST', '/api/organizer/boosts', { event_id: eventId, offer: 'boost_alert', city: 'kara', with_poster: true }, alice)).json();
  assert.equal(boost.amount, 4000 + 500);
  assert.equal(boost.posters, 1);
  assert.equal(boost.days, 7);
  assert.equal(boost.city, 'kara');
  assert.equal(boost.status, 'pending');

  const boosts = await (await send('GET', '/api/admin/boosts', undefined, admin)).json();
  assert.equal(boosts[0].event_name, 'Démo night');
  assert.equal((await send('POST', `/api/admin/boosts/${boosts[0].id}`, { status: 'approved' }, admin)).status, 200);
  const list = await (await send('GET', '/api/events')).json();
  assert.equal(list.find((e: { id: number }) => e.id === eventId).featured, 1);
  const stats = await (await send('GET', '/api/admin/stats', undefined, admin)).json();
  assert.equal(stats.revenue, 4500);
  assert.equal(stats.revenue_30d, 4500);
  me = await (await send('GET', '/api/organizer/me', undefined, alice)).json();
  assert.equal(me.plan.poster_credits, 2, 'the free first poster + the one bought with the pin');

  // The bell: Alice hears that her event is pinned; Kara hears about the event, Lomé doesn't.
  const mine = await (await send('GET', '/api/notifications?city=lome', undefined, alice)).json();
  assert.ok(mine.some((n: { title: string; personal: number }) => /épinglé/.test(n.title) && n.personal));
  assert.ok(mine.some((n: { title: string }) => /validée/.test(n.title)), 'organizer validation notified');
  const kara = await (await send('GET', '/api/notifications?city=kara')).json();
  assert.deepEqual(kara.map((n: { title: string }) => n.title), ['📌 Démo night']);
  assert.equal(kara[0].event_id, eventId);
  assert.equal((await (await send('GET', '/api/notifications?city=lome')).json()).length, 0);
  // Someone else never sees Alice's personal notifications.
  assert.equal((await (await send('GET', '/api/notifications?city=lome', undefined, bob)).json()).some((n: { personal: number }) => n.personal), false);
});

test('admin: announcement to one town or to everyone', async () => {
  assert.equal((await send('POST', '/api/admin/notifications', { title: 'Hi' }, admin)).status, 400);
  assert.equal((await send('POST', '/api/admin/notifications', { title: 'Pour tout le monde' }, alice)).status, 401);
  assert.equal((await send('POST', '/api/admin/notifications', { title: 'Grand repas à Sokodé', city: 'sokode' }, admin)).status, 201);
  assert.equal((await send('POST', '/api/admin/notifications', { title: 'Bonne année à tous', body: 'Merci la communauté' }, admin)).status, 201);
  const sokode = (await (await send('GET', '/api/notifications?city=sokode')).json()).map((n: { title: string }) => n.title);
  assert.ok(sokode.includes('Grand repas à Sokodé') && sokode.includes('Bonne année à tous'));
  const kara = (await (await send('GET', '/api/notifications?city=kara')).json()).map((n: { title: string }) => n.title);
  assert.ok(!kara.includes('Grand repas à Sokodé') && kara.includes('Bonne année à tous'));
  const sent = await (await send('GET', '/api/admin/notifications', undefined, admin)).json();
  assert.ok(sent.length >= 2);
});

test('admin: 5 wrong passwords → 429', async () => {
  let last = 0;
  for (let i = 0; i < 6; i++) last = (await send('POST', '/api/admin/login', { email: ADMIN_EMAIL, password: 'faux' }, '', '10.9.9.9')).status;
  assert.equal(last, 429);
});

test('admin disabled when not configured', async () => {
  const app = express();
  await registerApi(app, sqliteDb(new Database(':memory:')), os.tmpdir(), {});
  const s = await new Promise<Server>((r) => {
    const x = app.listen(0, () => r(x));
  });
  const url = `http://127.0.0.1:${(s.address() as AddressInfo).port}/api/admin/login`;
  const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD }) });
  assert.equal(res.status, 503);
  s.close();
});

test('signup as an event organizer creates the request automatically', async () => {
  const bad = await send('POST', '/api/auth/signup', { phone: '95000010', password: 'motdepasse1', pseudo: 'Orga', real_name: 'Orga Réel', account_type: 'organizer' }, '', '10.1.0.2');
  assert.equal(bad.status, 400); // organization name required
  const res = await send('POST', '/api/auth/signup', { phone: '95000010', password: 'motdepasse1', pseudo: 'Orga', real_name: 'Orga Réel', account_type: 'organizer', org_name: 'Mariages Lomé', org_kind: 'Mariage' }, '', '10.1.0.2');
  assert.equal(res.status, 201);
  const user = await res.json();
  assert.equal(user.account_type, 'organizer');
  const me = await (await send('GET', '/api/organizer/me', undefined, cookieOf(res))).json();
  assert.equal(me.request.status, 'pending');
  assert.equal(me.request.org_name, 'Mariages Lomé');
  const plain = await (await send('POST', '/api/auth/signup', { phone: '95000011', password: 'motdepasse1', pseudo: 'Mangeur', real_name: 'M Réel' }, '', '10.1.0.2')).json();
  assert.equal(plain.account_type, 'user');
});

test('organizer: cancel one of my own events, never someone else’s', async () => {
  const host = await signup('95000030', 'Hote');
  const bob = host.cookie;
  const { id } = await (await send('POST', '/api/events', event('Annulé'), bob)).json();
  await send('POST', `/api/events/${id}/join`, undefined, alice);
  await send('POST', `/api/events/${id}/comments`, { content: 'On vient !' }, alice);
  // Alice is not the host: the event "does not exist" for her.
  assert.equal((await send('DELETE', `/api/organizer/events/${id}`, undefined, alice)).status, 404);
  assert.equal((await send('GET', `/api/events/${id}`)).status, 200);
  assert.equal((await send('DELETE', '/api/organizer/events/abc', undefined, bob)).status, 404);
  assert.equal((await send('DELETE', `/api/organizer/events/${id}`)).status, 401);
  await send('POST', '/api/admin/notifications', { title: 'Repas annulé bientôt', city: 'lome', event_id: id }, admin);
  assert.equal((await send('DELETE', `/api/organizer/events/${id}`, undefined, bob)).status, 200);
  assert.equal((await send('GET', `/api/events/${id}`)).status, 404);
  const left = await (await send('GET', '/api/notifications?city=lome')).json();
  assert.equal(left.some((n: { event_id: number }) => n.event_id === id), false, 'no notification leads to a deleted event');
  const me = await (await send('GET', '/api/organizer/me', undefined, bob)).json();
  assert.equal(me.events.some((e: { id: number }) => e.id === id), false);
});

test('organizer refused or removed: back to a personal account, never « validation en cours » forever', async () => {
  const { cookie, id } = await signup('95000020', 'Refusee');
  await send('POST', '/api/organizer/request', { org_name: 'Asso test', kind: 'Association' }, cookie);
  assert.equal((await (await send('GET', '/api/auth/me', undefined, cookie)).json()).account_type, 'organizer');
  const reqs = await (await send('GET', '/api/admin/organizer-requests', undefined, admin)).json();
  const mine = reqs.find((r: { pseudo: string; status: string }) => r.pseudo === 'Refusee' && r.status === 'pending');
  assert.equal((await send('POST', `/api/admin/organizer-requests/${mine.id}`, { status: 'refused' }, admin)).status, 200);
  const me = await (await send('GET', '/api/auth/me', undefined, cookie)).json();
  assert.equal(me.account_type, 'user');
  assert.equal(me.organizer, false);

  // Asking again, then the admin promotes by hand: the waiting request is settled too.
  assert.equal((await send('POST', '/api/organizer/request', { org_name: 'Asso test', kind: 'Association' }, cookie)).status, 201);
  assert.equal((await send('PATCH', `/api/admin/users/${id}`, { organizer: true }, admin)).status, 200);
  const after = await (await send('GET', '/api/admin/organizer-requests', undefined, admin)).json();
  assert.equal(after.some((r: { pseudo: string; status: string }) => r.pseudo === 'Refusee' && r.status === 'pending'), false);
  assert.equal((await (await send('GET', '/api/auth/me', undefined, cookie)).json()).organizer, true);

  // Removed by the admin: personal account again.
  await send('PATCH', `/api/admin/users/${id}`, { organizer: false }, admin);
  const removed = await (await send('GET', '/api/auth/me', undefined, cookie)).json();
  assert.equal(removed.organizer, false);
  assert.equal(removed.account_type, 'user');
});

test('events: a date older than yesterday is refused', async () => {
  const res = await send('POST', '/api/events', event('Trop tard', isoDay(-3)), bob);
  assert.equal(res.status, 400);
  assert.match((await res.json()).error, /déjà passée/);
});

test('community stats: real counts for the offers page', async () => {
  const s = await (await send('GET', '/api/community-stats')).json();
  assert.ok(s.members >= 2);
  assert.equal(typeof s.organizers, 'number');
  assert.equal(typeof s.upcoming_events, 'number');
});

/** A new account, made organizer by the admin. */
async function organizer(phone: string, pseudo: string) {
  const u = await signup(phone, pseudo);
  assert.equal((await send('PATCH', `/api/admin/users/${u.id}`, { organizer: true }, admin)).status, 200);
  return u;
}

test('organizer: new poster for my own event only, and only one of our photos', async () => {
  const { cookie: host } = await organizer('95000031', 'Affichiste');
  const { id } = await (await send('POST', '/api/events', event('Avec affiche'), host)).json();
  assert.equal((await send('PATCH', `/api/organizer/events/${id}/poster`, { poster_url: '/uploads/123-abc.jpg' }, alice)).status, 404);
  assert.equal((await send('PATCH', `/api/organizer/events/${id}/poster`, { poster_url: 'https://evil.example/x.jpg' }, host)).status, 400);
  assert.equal((await send('PATCH', `/api/organizer/events/${id}/poster`, { poster_url: '/uploads/123-abc.jpg' }, host)).status, 200);
  assert.equal((await (await send('GET', `/api/events/${id}`)).json()).poster_url, '/uploads/123-abc.jpg');
});

test('posters: the first is offered, redoing it is free, then 1 poster or a pack validated by the admin', async () => {
  const { cookie: host } = await organizer('95000032', 'Graphiste');
  const plan = async () => (await (await send('GET', '/api/organizer/me', undefined, host)).json()).plan;
  assert.equal((await plan()).poster_credits, 1);
  const { id: first } = await (await send('POST', '/api/events', event('Affiche 1'), host)).json();
  const { id: second } = await (await send('POST', '/api/events', event('Affiche 2'), host)).json();
  const put = (id: number, url = '/uploads/1-a.jpg') => send('PATCH', `/api/organizer/events/${id}/poster`, { poster_url: url }, host);
  assert.equal((await put(first)).status, 200);
  assert.equal((await plan()).poster_credits, 0);
  assert.equal((await put(first, '/uploads/2-b.jpg')).status, 200, 'changing the poster of the same event is free');
  const none = await put(second);
  assert.equal(none.status, 402);
  assert.match((await none.json()).error, /500 F/);

  assert.equal((await send('POST', '/api/organizer/purchases', { item: 'tout' }, host)).status, 400);
  assert.equal((await send('POST', '/api/organizer/purchases', { item: 'poster_pack' }, bob)).status, 403, 'members do not buy posters');
  const buy = await (await send('POST', '/api/organizer/purchases', { item: 'poster_pack' }, host)).json();
  assert.equal(buy.amount, 2000);
  assert.equal((await send('POST', '/api/organizer/purchases', { item: 'poster_pack' }, host)).status, 409, 'one waiting payment per item');
  const list = await (await send('GET', '/api/admin/purchases', undefined, admin)).json();
  assert.equal(list[0].item, 'poster_pack');
  assert.equal((await send('POST', `/api/admin/purchases/${buy.id}`, { status: 'approved' }, admin)).status, 200);
  assert.equal((await send('POST', `/api/admin/purchases/${buy.id}`, { status: 'approved' }, admin)).status, 409);
  assert.equal((await plan()).poster_credits, 5);
  // Two taps at once on the same event: one poster spent, not two.
  const both = await Promise.all([put(second), put(second, '/uploads/3-c.jpg')]);
  assert.deepEqual(both.map((r) => r.status), [200, 200]);
  assert.equal((await plan()).poster_credits, 4);
  const mine = await (await send('GET', '/api/notifications?city=lome', undefined, host)).json();
  assert.ok(mine.some((n: { title: string }) => /5 affiches/.test(n.title)));
});

test('members: 2 upcoming meals at a time, never « sur inscription »', async () => {
  const { cookie: member } = await signup('95000033', 'Jeune');
  assert.equal((await send('POST', '/api/events', event('Repas 1'), member)).status, 200);
  const { id } = await (await send('POST', '/api/events', event('Repas 2'), member)).json();
  const third = await send('POST', '/api/events', event('Repas 3'), member);
  assert.equal(third.status, 409);
  assert.match((await third.json()).error, /2 repas repérés/);
  // Deleting one of them frees a place.
  assert.equal((await send('DELETE', `/api/organizer/events/${id}`, undefined, member)).status, 200);
  assert.equal((await send('POST', '/api/events', event('Repas 3'), member)).status, 200);
  await send('DELETE', `/api/organizer/events/${id}`, undefined, member);
  const signupLink = await send('POST', '/api/events', { ...event('Sur inscription'), registration_required: true, registration_url: 'https://forms.gle/x' }, member);
  assert.equal(signupLink.status, 403);
});

test('organizers: 3 upcoming for free, Pro = unlimited + one « Épinglé + Alerte » included', async () => {
  const { cookie: host, id: hostId } = await organizer('95000034', 'Promo');
  for (const n of [1, 2, 3]) assert.equal((await send('POST', '/api/events', event(`Soirée ${n}`), host)).status, 200);
  const fourth = await send('POST', '/api/events', event('Soirée 4'), host);
  assert.equal(fourth.status, 409);
  assert.match((await fourth.json()).error, /Organisateur Pro/);
  let me = await (await send('GET', '/api/organizer/me', undefined, host)).json();
  assert.deepEqual([me.plan.pro, me.plan.upcoming, me.plan.upcoming_limit], [false, 3, 3]);

  const pro = await (await send('POST', '/api/organizer/purchases', { item: 'pro' }, host)).json();
  assert.equal(pro.amount, 10000);
  assert.equal((await send('POST', `/api/admin/purchases/${pro.id}`, { status: 'approved' }, admin)).status, 200);
  me = await (await send('GET', '/api/organizer/me', undefined, host)).json();
  assert.equal(me.plan.pro, true);
  assert.equal(me.plan.upcoming_limit, null);
  assert.equal(me.plan.alert_credits, 1);
  assert.ok(me.plan.pro_until > Date.now() + 29 * 86_400_000);
  const { id: fourthId } = await (await send('POST', '/api/events', event('Soirée 4'), host)).json();
  assert.ok(fourthId);

  // The included alert goes live at once, free.
  const included = await (await send('POST', '/api/organizer/boosts', { event_id: fourthId, offer: 'boost_alert', city: 'sokode', with_poster: true }, host)).json();
  assert.deepEqual([included.status, included.amount, included.included], ['approved', 0, true]);
  assert.equal((await (await send('GET', '/api/events')).json()).find((e: { id: number }) => e.id === fourthId).featured, 1);
  assert.ok((await (await send('GET', '/api/notifications?city=sokode')).json()).some((n: { title: string }) => n.title === '📌 Soirée 4'));
  // The next one is paid again (and Pro needs no « + 1 affiche »).
  const { id: other } = await (await send('POST', '/api/events', event('Soirée 5'), host)).json();
  const paid = await (await send('POST', '/api/organizer/boosts', { event_id: other, offer: 'boost_alert', city: 'sokode', with_poster: true }, host)).json();
  assert.deepEqual([paid.status, paid.amount, paid.posters], ['pending', 4000, 0]);
  // Pro: posters without credits.
  me = await (await send('GET', '/api/organizer/me', undefined, host)).json();
  for (const e of me.events.slice(0, 3)) assert.equal((await send('PATCH', `/api/organizer/events/${e.id}/poster`, { poster_url: '/uploads/9-z.jpg' }, host)).status, 200);
  const stats = await (await send('GET', '/api/admin/stats', undefined, admin)).json();
  assert.ok(stats.pro_organizers >= 1);
  assert.equal(stats.pending_purchases, 0);
  assert.ok((await (await send('GET', '/api/admin/users', undefined, admin)).json()).find((u: { id: string }) => u.id === hostId).pro_until > Date.now());
});
