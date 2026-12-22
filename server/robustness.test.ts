import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import Database from 'better-sqlite3';
import express from 'express';
import { sqliteDb } from './db.ts';
import { registerApi, validateEvent } from './api.ts';
import { hashPassword } from './auth.ts';

/** YYYY-MM-DD, n days from today: tests never go stale with the calendar. */
const inDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

// Fake admin for tests only.
const ADMIN_EMAIL = 'admin@example.test';
const ADMIN_PASSWORD = 'test-admin-pass';

let server: Server;
let base = '';
let host = '';
let guest = '';
let other = '';
let admin = '';

const event = { name: 'Buffet du quartier', location: 'Bè', latitude: 6.13, longitude: 1.23, date: inDays(30), time: '12:00', type: 'Fête', food_certainty: 'confirmed' };
const send = (method: string, p: string, body?: unknown, cookie = '', ip = '10.2.0.1') =>
  fetch(base + p, { method, headers: { 'Content-Type': 'application/json', cookie, 'x-forwarded-for': ip }, body: body === undefined ? undefined : JSON.stringify(body) });
const cookieOf = (res: Response) => (res.headers.get('set-cookie') ?? '').split(';')[0];
const signup = async (phone: string, pseudo: string) =>
  cookieOf(await send('POST', '/api/auth/signup', { phone, password: 'motdepasse1', pseudo, first_name: pseudo, last_name: 'TEST', accept_rules: true }));

before(async () => {
  const app = express();
  await registerApi(app, sqliteDb(new Database(':memory:')), os.tmpdir(), { adminEmail: ADMIN_EMAIL, adminPasswordHash: await hashPassword(ADMIN_PASSWORD) });
  await new Promise<void>((r) => (server = app.listen(0, () => r())));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  host = await signup('97000001', 'Hote');
  guest = await signup('97000002', 'Invite');
  other = await signup('97000003', 'Autre');
  admin = cookieOf(await send('POST', '/api/admin/login', { email: ADMIN_EMAIL, password: ADMIN_PASSWORD }));
});
after(() => server.close());

test('join: a double tap counts the person once', async () => {
  const { id } = await (await send('POST', '/api/events', event, host)).json();
  const results = await Promise.all(Array.from({ length: 5 }, () => send('POST', `/api/events/${id}/join`, undefined, guest)));
  assert.ok(results.every((r) => r.status === 200));
  const list = await (await send('GET', '/api/events', undefined, guest)).json();
  assert.equal(list.find((e: { id: number }) => e.id === id).participant_count, 1);
  const detail = await (await send('GET', `/api/events/${id}`, undefined, guest)).json();
  assert.equal(detail.participants.length, 1);
});

test('event: impossible dates, times and positions are refused', () => {
  for (const date of ['2026-02-30', '2026-13-01', '2026-00-10', '2026-04-31']) assert.ok('error' in validateEvent({ ...event, date }), date);
  for (const time of ['24:00', '12:60', '99:99']) assert.ok('error' in validateEvent({ ...event, time }), time);
  for (const pos of [{ latitude: 95 }, { latitude: -91 }, { longitude: 181 }, { longitude: -200 }]) assert.ok('error' in validateEvent({ ...event, ...pos }), JSON.stringify(pos));
  assert.ok('value' in validateEvent({ ...event, date: '2028-02-29', time: '23:59', latitude: -90, longitude: 180 }));
  const deadline = validateEvent({ ...event, registration_required: true, registration_info: 'Sur place', registration_deadline: '2026-11-31' });
  assert.ok('error' in deadline);
});

test('views: the host does not count, the same visitor counts once', async () => {
  const { id } = await (await send('POST', '/api/events', event, host)).json();
  const views = async () => {
    const list = await (await send('GET', '/api/organizer/me', undefined, host)).json();
    return list.events.find((e: { id: number }) => e.id === id).view_count;
  };
  await send('GET', `/api/events/${id}`, undefined, host);
  await send('GET', `/api/events/${id}`, undefined, host);
  assert.equal(await views(), 0);
  for (let i = 0; i < 3; i++) await send('GET', `/api/events/${id}`, undefined, guest);
  assert.equal(await views(), 1);
  await send('GET', `/api/events/${id}`, undefined, other);
  await send('GET', `/api/events/${id}`, undefined, '', '10.9.9.9');
  await send('GET', `/api/events/${id}`, undefined, '', '10.9.9.9');
  assert.equal(await views(), 3);
});

test('admin: an organizer request already decided cannot be decided again', async () => {
  const asker = await signup('97000004', 'Asso');
  assert.equal((await send('POST', '/api/organizer/request', { org_name: 'Asso du quartier', kind: 'Association' }, asker)).status, 201);
  const reqs = await (await send('GET', '/api/admin/organizer-requests', undefined, admin)).json();
  const r = reqs.find((x: { org_name: string }) => x.org_name === 'Asso du quartier');
  assert.equal((await send('POST', `/api/admin/organizer-requests/${r.id}`, { status: 'approved' }, admin)).status, 200);
  assert.equal((await send('POST', `/api/admin/organizer-requests/${r.id}`, { status: 'refused' }, admin)).status, 409);
  const me = await (await send('GET', '/api/organizer/me', undefined, asker)).json();
  assert.equal(me.role, 'organizer');
});

test('join: the database itself refuses the same person twice on one event', async () => {
  const { ensureSchema } = await import('./schema.ts');
  const db = sqliteDb(new Database(':memory:'));
  await ensureSchema(db);
  await db.run("INSERT INTO events (id, name, location, date) VALUES (1, 'Test', 'Bè', '2026-12-30')");
  await db.run('INSERT INTO participants (event_id, user_email) VALUES (?, ?)', 1, 'u_a');
  await assert.rejects(db.run('INSERT INTO participants (event_id, user_email) VALUES (?, ?)', 1, 'u_a'));
  await db.run('INSERT INTO participants (event_id, user_email) VALUES (?, ?)', 1, 'u_b');
});

test('profile: once the identity is verified, the legal name is locked (the pseudo can still change)', async () => {
  const me = await (await send('GET', '/api/auth/me', undefined, guest)).json();
  assert.equal((await send('PATCH', `/api/admin/users/${me.id}`, { verified: true }, admin)).status, 200);
  const rename = await send('PATCH', '/api/auth/me', { first_name: 'Autre', last_name: 'PERSONNE' }, guest);
  assert.equal(rename.status, 409);
  const legacy = await send('PATCH', '/api/auth/me', { real_name: 'Autre Personne' }, guest);
  assert.equal(legacy.status, 409);
  const pseudo = await send('PATCH', '/api/auth/me', { pseudo: 'Invite2', first_name: me.first_name, last_name: me.last_name }, guest);
  assert.equal(pseudo.status, 200);
  const after = await (await send('GET', '/api/auth/me', undefined, guest)).json();
  assert.equal(after.pseudo, 'Invite2');
  assert.equal(after.last_name, me.last_name);
  assert.equal(after.verified, true);
});

test('identity: the database keeps a single pending request per person', async () => {
  const { ensureSchema } = await import('./schema.ts');
  const db = sqliteDb(new Database(':memory:'));
  await ensureSchema(db);
  await db.run("INSERT INTO identity_checks (user_id, doc_type) VALUES ('u_a', 'cni')");
  await assert.rejects(db.run("INSERT INTO identity_checks (user_id, doc_type) VALUES ('u_a', 'cni')"));
  await db.run("UPDATE identity_checks SET status = 'refused' WHERE user_id = 'u_a'");
  await db.run("INSERT INTO identity_checks (user_id, doc_type) VALUES ('u_a', 'passeport')"); // a new try after a refusal
});

test('pseudo: nobody can pass themselves off as the team', async () => {
  for (const pseudo of ['Mivadounuu', 'Équipe Mivadounuu', 'admin', 'Modérateur', 'Support_Officiel', 'M i v a d o u n u u']) {
    const res = await send('POST', '/api/auth/signup', { phone: '97000040', password: 'motdepasse1', pseudo, first_name: 'Kossi', last_name: 'MENSAH', accept_rules: true }, '', '10.2.0.40');
    assert.equal(res.status, 400, pseudo);
    assert.match((await res.json()).error, /réservé/, pseudo);
  }
  // Renaming yourself afterwards is refused the same way; a normal pseudo is fine.
  const res = await send('PATCH', '/api/auth/me', { pseudo: 'Equipe-Mivadounuu' }, other);
  assert.equal(res.status, 400);
  assert.equal((await send('PATCH', '/api/auth/me', { pseudo: 'Admir' }, other)).status, 200);
});
