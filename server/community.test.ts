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

/** YYYY-MM-DD, n days from today: tests never go stale with the calendar. */
const inDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

// Fake admin for tests only.
const ADMIN_EMAIL = 'admin@example.test';
const ADMIN_PASSWORD = 'test-admin-pass';

let server: Server;
let base = '';
let admin = '';
const u: Record<string, { cookie: string; id: string }> = {};

function send(method: string, p: string, body?: unknown, cookie = '') {
  return fetch(base + p, { method, headers: { 'Content-Type': 'application/json', cookie }, body: body === undefined ? undefined : JSON.stringify(body) });
}
const cookieOf = (res: Response) => (res.headers.get('set-cookie') ?? '').split(';')[0];
const json = async (res: Response | Promise<Response>) => (await res).json();

async function signup(name: string, phone: string, extra: Record<string, unknown> = {}) {
  const res = await send('POST', '/api/auth/signup', { phone, password: 'motdepasse1', pseudo: name, first_name: name, last_name: 'Test', ...extra });
  assert.equal(res.status, 201);
  u[name] = { cookie: cookieOf(res), id: (await res.json()).id };
}
async function chat(who: string, content: string): Promise<number> {
  assert.equal((await send('POST', '/api/chat', { content }, u[who].cookie)).status, 200);
  const list = await json(send('GET', '/api/chat', undefined, u[who].cookie));
  return list.filter((m: { content: string }) => m.content === content).at(-1).id;
}
const event = { name: 'Fête de quartier', location: 'Bè', latitude: 6.13, longitude: 1.23, date: inDays(30), time: '12:00', type: 'Fête', food_certainty: 'confirmed', description: 'Riz' };

before(async () => {
  const app = express();
  await registerApi(app, sqliteDb(new Database(':memory:')), os.tmpdir(), { adminEmail: ADMIN_EMAIL, adminPasswordHash: await hashPassword(ADMIN_PASSWORD) });
  await new Promise<void>((r) => (server = app.listen(0, () => r())));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  await signup('Ama', '96000001', { accept_rules: true });
  for (const [i, n] of ['Bob', 'Cara', 'Dede'].entries()) await signup(n, `9600001${i}`);
  admin = cookieOf(await send('POST', '/api/admin/login', { email: ADMIN_EMAIL, password: ADMIN_PASSWORD }));
});
after(() => server.close());

test('sign-up records that the community rules were accepted', async () => {
  assert.equal((await json(send('GET', '/api/auth/me', undefined, u.Ama.cookie))).rules_accepted, true);
  assert.equal((await json(send('GET', '/api/auth/me', undefined, u.Bob.cookie))).rules_accepted, false);
});

test('report a chat message: once per person, never your own, hidden after 3 people', async () => {
  const id = await chat('Ama', 'Envoie-moi 5000 par Flooz');
  assert.equal((await send('POST', '/api/reports', { target_type: 'chat', target_id: id, reason: 'Arnaque' })).status, 401);
  assert.equal((await send('POST', '/api/reports', { target_type: 'chat', target_id: id, reason: 'Arnaque' }, u.Ama.cookie)).status, 400);
  assert.equal((await send('POST', '/api/reports', { target_type: 'chat', target_id: 999999, reason: 'Arnaque' }, u.Bob.cookie)).status, 404);
  assert.equal((await send('POST', '/api/reports', { target_type: 'nope', target_id: id }, u.Bob.cookie)).status, 400);
  assert.equal((await send('POST', '/api/reports', { target_type: 'chat', target_id: id, reason: 'Arnaque' }, u.Bob.cookie)).status, 201);
  assert.equal((await send('POST', '/api/reports', { target_type: 'chat', target_id: id, reason: 'Arnaque' }, u.Bob.cookie)).status, 409);
  await send('POST', '/api/reports', { target_type: 'chat', target_id: id, reason: 'Arnaque' }, u.Cara.cookie);
  assert.ok((await json(send('GET', '/api/chat'))).some((m: { id: number }) => m.id === id), 'still shown after 2 reports');
  await send('POST', '/api/reports', { target_type: 'chat', target_id: id, reason: 'Arnaque' }, u.Dede.cookie);
  assert.equal((await json(send('GET', '/api/chat'))).some((m: { id: number }) => m.id === id), false, 'hidden after 3 reports');

  // The admin sees it once, with its 3 reports and its text.
  const reports = await json(send('GET', '/api/admin/reports', undefined, admin));
  const r = reports.find((x: { target_type: string; target_id: number }) => x.target_type === 'chat' && x.target_id === id);
  assert.equal(r.count, 3);
  assert.equal(r.hidden, true);
  assert.equal(r.content, 'Envoie-moi 5000 par Flooz');
  assert.equal(r.author_name, 'Ama');
  assert.deepEqual(r.reasons, ['Arnaque']);

  // Dismissed: shown again, gone from the list.
  assert.equal((await send('POST', '/api/admin/reports/dismiss', { target_type: 'chat', target_id: id }, admin)).status, 200);
  assert.ok((await json(send('GET', '/api/chat'))).some((m: { id: number }) => m.id === id));
  assert.equal((await json(send('GET', '/api/admin/reports', undefined, admin))).some((x: { target_id: number; target_type: string }) => x.target_type === 'chat' && x.target_id === id), false);
});

test('reactions: one per person, change it, take it back', async () => {
  const id = await chat('Bob', 'Le buffet est ouvert !');
  const react = (who: string, emoji: string) => send('POST', '/api/reactions', { target_type: 'chat', target_id: id, emoji }, u[who].cookie);
  const mine = async (who: string) => (await json(send('GET', '/api/chat', undefined, u[who].cookie))).find((m: { id: number }) => m.id === id).reactions;
  assert.equal((await react('Ama', '👍')).status, 200);
  await react('Cara', '👍');
  assert.deepEqual(await mine('Ama'), [{ emoji: '👍', count: 2, mine: true }]);
  await react('Ama', '❤️');
  // Always in the same order (👍 ❤️ 😂 🙏): chips never jump around.
  assert.deepEqual(await mine('Ama'), [{ emoji: '👍', count: 1, mine: false }, { emoji: '❤️', count: 1, mine: true }]);
  await react('Ama', '❤️');
  assert.deepEqual(await mine('Ama'), [{ emoji: '👍', count: 1, mine: false }]);
  assert.equal((await react('Ama', '💩')).status, 400);
  assert.equal((await send('POST', '/api/reactions', { target_type: 'chat', target_id: id, emoji: '👍' })).status, 401);
});

test('delete my own chat message, not someone else’s', async () => {
  const id = await chat('Cara', 'Message à retirer');
  assert.equal((await send('DELETE', `/api/chat/${id}`, undefined, u.Bob.cookie)).status, 404);
  assert.equal((await send('DELETE', `/api/chat/${id}`, undefined, u.Cara.cookie)).status, 200);
  assert.equal((await json(send('GET', '/api/chat'))).some((m: { id: number }) => m.id === id), false);
});

test('comments: report, react, deleted by their author or by the event host', async () => {
  const { id: eventId } = await json(send('POST', '/api/events', event, u.Ama.cookie));
  await send('POST', `/api/events/${eventId}/comments`, { content: 'Faux repas !' }, u.Bob.cookie);
  await send('POST', `/api/events/${eventId}/comments`, { content: 'On arrive' }, u.Cara.cookie);
  const comments = (await json(send('GET', `/api/events/${eventId}`))).comments;
  const bad = comments.find((c: { content: string }) => c.content === 'Faux repas !').id;
  const good = comments.find((c: { content: string }) => c.content === 'On arrive').id;

  assert.equal((await send('POST', '/api/reactions', { target_type: 'comment', target_id: good, emoji: '🙏' }, u.Ama.cookie)).status, 200);
  const detail = await json(send('GET', `/api/events/${eventId}`, undefined, u.Ama.cookie));
  assert.deepEqual(detail.comments.find((c: { id: number }) => c.id === good).reactions, [{ emoji: '🙏', count: 1, mine: true }]);

  assert.equal((await send('POST', '/api/reports', { target_type: 'comment', target_id: bad, reason: 'Insulte' }, u.Dede.cookie)).status, 201);
  assert.equal((await send('DELETE', `/api/comments/${bad}`, undefined, u.Dede.cookie)).status, 404, 'a stranger cannot');
  assert.equal((await send('DELETE', `/api/comments/${bad}`, undefined, u.Ama.cookie)).status, 200, 'the host can');
  assert.equal((await send('DELETE', `/api/comments/${good}`, undefined, u.Cara.cookie)).status, 200, 'the author can');
  assert.equal((await json(send('GET', `/api/events/${eventId}`))).comments.length, 0);
  // Its reports went with it.
  assert.equal((await json(send('GET', '/api/admin/reports', undefined, admin))).some((x: { target_type: string; target_id: number }) => x.target_type === 'comment' && x.target_id === bad), false);
});

test('events are reported through the same door, and still the old one', async () => {
  const { id } = await json(send('POST', '/api/events', { ...event, name: 'Faux mariage' }, u.Bob.cookie));
  assert.equal((await send('POST', '/api/reports', { target_type: 'event', target_id: id, reason: 'Faux repas' }, u.Cara.cookie)).status, 201);
  assert.equal((await send('POST', `/api/events/${id}/report`, { reason: 'Arnaque' }, u.Dede.cookie)).status, 200);
  const r = (await json(send('GET', '/api/admin/reports', undefined, admin))).find((x: { target_type: string; target_id: number }) => x.target_type === 'event' && x.target_id === id);
  assert.equal(r.count, 2);
  assert.equal(r.content, 'Faux mariage');
  assert.deepEqual([...r.reasons].sort(), ['Arnaque', 'Faux repas']);
});

test('admin deletes a message, suspends its author for 7 days, then lifts it', async () => {
  const id = await chat('Dede', 'Spam spam spam');
  await send('POST', '/api/reports', { target_type: 'chat', target_id: id, reason: 'Pub / spam' }, u.Ama.cookie);
  assert.equal((await send('DELETE', `/api/admin/chat/${id}`, undefined, admin)).status, 200);
  assert.equal((await json(send('GET', '/api/chat'))).some((m: { id: number }) => m.id === id), false);

  assert.equal((await send('PATCH', `/api/admin/users/${u.Dede.id}`, { suspended_days: 7 }, admin)).status, 200);
  const blocked = await send('POST', '/api/chat', { content: 'Encore moi' }, u.Dede.cookie);
  assert.equal(blocked.status, 403);
  assert.match((await blocked.json()).error, /suspendu/);
  assert.equal((await send('POST', '/api/events', event, u.Dede.cookie)).status, 403);
  const users = await json(send('GET', '/api/admin/users', undefined, admin));
  assert.ok(users.find((x: { id: string }) => x.id === u.Dede.id).suspended_until > Date.now());
  // Reading still works.
  assert.equal((await send('GET', '/api/chat', undefined, u.Dede.cookie)).status, 200);

  await send('PATCH', `/api/admin/users/${u.Dede.id}`, { suspended_days: 0 }, admin);
  assert.equal((await send('POST', '/api/chat', { content: 'Pardon' }, u.Dede.cookie)).status, 200);
});

test('hidden comments are not counted, and an event is not « reported » because of its comments', async () => {
  const { id } = await json(send('POST', '/api/events', { ...event, name: 'Déjeuner propre' }, u.Bob.cookie));
  await send('POST', `/api/events/${id}/comments`, { content: 'Venez payer 2000 F' }, u.Ama.cookie);
  const detail = await json(send('GET', `/api/events/${id}`, undefined, u.Bob.cookie));
  const commentId = detail.comments[0].id;
  for (const who of ['Bob', 'Cara', 'Dede']) await send('POST', '/api/reports', { target_type: 'comment', target_id: commentId, reason: 'Arnaque' }, u[who].cookie);

  const card = (await json(send('GET', '/api/events', undefined, u.Bob.cookie))).find((e: { id: number }) => e.id === id);
  assert.equal(card.comment_count, 0);
  const row = (await json(send('GET', '/api/admin/events', undefined, admin))).find((e: { id: number }) => e.id === id);
  assert.equal(row.report_count, 0);
  assert.equal(row.comment_count, 0);
  await send('POST', '/api/reports', { target_type: 'event', target_id: id, reason: 'Faux repas' }, u.Cara.cookie);
  assert.equal((await json(send('GET', '/api/admin/events', undefined, admin))).find((e: { id: number }) => e.id === id).report_count, 1);
});

test('a suspended organizer cannot ask for a promotion', async () => {
  await send('PATCH', `/api/admin/users/${u.Cara.id}`, { organizer: true }, admin);
  const { id } = await json(send('POST', '/api/events', { ...event, name: 'Soirée Cara' }, u.Cara.cookie));
  await send('PATCH', `/api/admin/users/${u.Cara.id}`, { suspended_days: 7 }, admin);
  const res = await send('POST', '/api/organizer/boosts', { event_id: id, offer: 'boost' }, u.Cara.cookie);
  assert.equal(res.status, 403);
  assert.match((await res.json()).error, /suspendu/);
  await send('PATCH', `/api/admin/users/${u.Cara.id}`, { suspended_days: 0 }, admin);
});
