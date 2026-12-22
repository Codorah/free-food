import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import Database from 'better-sqlite3';
import express from 'express';
import { sqliteDb } from './db.ts';
import { registerApi, validateEvent } from './api.ts';

/** YYYY-MM-DD, n days from today: tests never go stale with the calendar. */
const inDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

let server: Server;
let base = '';
let cookie = '';
const db = sqliteDb(new Database(':memory:'));

const event = { name: 'Atelier IA', location: 'CUBE, Tokoin', latitude: 6.14, longitude: 1.22, date: inDays(30), time: '10:00', type: 'Event tech', food_certainty: 'confirmed' };
const send = (method: string, p: string, body?: unknown) =>
  fetch(base + p, { method, headers: { 'Content-Type': 'application/json', cookie }, body: body === undefined ? undefined : JSON.stringify(body) });

before(async () => {
  const app = express();
  await registerApi(app, db, os.tmpdir());
  await new Promise<void>((r) => (server = app.listen(0, () => r())));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const res = await send('POST', '/api/auth/signup', { phone: '98000001', password: 'motdepasse1', pseudo: 'Orga', first_name: 'Eli', last_name: 'DOE', accept_rules: true });
  cookie = (res.headers.get('set-cookie') ?? '').split(';')[0];
  // « Sur inscription » is for validated organizers.
  await db.run("UPDATE users SET role = 'organizer', account_type = 'organizer' WHERE id = ?", (await res.json()).id);
});
after(() => server.close());

test('registration: free entry by default, nothing stored', () => {
  const v = validateEvent({ ...event, registration_url: 'https://forms.gle/abc' });
  assert.ok('value' in v);
  assert.equal(v.value.registration_required, false);
  assert.equal(v.value.registration_url, null);
});

test('registration: needs a link or a way to register', () => {
  const none = validateEvent({ ...event, registration_required: true });
  assert.ok('error' in none);
  assert.match(none.error, /comment s'inscrire/i);
  const withInfo = validateEvent({ ...event, registration_required: true, registration_info: 'Message WhatsApp à l’organisateur' });
  assert.ok('value' in withInfo);
  assert.equal(withInfo.value.registration_info, 'Message WhatsApp à l’organisateur');
});

test('registration: only real web links, deadline not after the event', () => {
  for (const bad of ['javascript:alert(1)', 'ftp://x.org', 'forms.gle', 'https://']) {
    const v = validateEvent({ ...event, registration_required: true, registration_url: bad });
    assert.ok('error' in v, bad);
  }
  const late = validateEvent({ ...event, registration_required: true, registration_url: 'https://lu.ma/x', registration_deadline: inDays(31) });
  assert.ok('error' in late);
  const bad = validateEvent({ ...event, registration_required: true, registration_url: 'https://lu.ma/x', registration_deadline: 'demain' });
  assert.ok('error' in bad);
  const ok = validateEvent({ ...event, registration_required: true, registration_url: 'https://lu.ma/x', registration_deadline: inDays(28) });
  assert.ok('value' in ok);
  assert.equal(ok.value.registration_deadline, inDays(28));
});

test('registration: saved with the event and shown in the list and the detail', async () => {
  const res = await send('POST', '/api/events', { ...event, registration_required: true, registration_url: 'https://forms.gle/abc', registration_info: 'Places limitées', registration_deadline: inDays(29) });
  assert.equal(res.status, 200);
  const { id } = await res.json();
  const detail = await (await send('GET', `/api/events/${id}`)).json();
  assert.equal(Number(detail.registration_required), 1);
  assert.equal(detail.registration_url, 'https://forms.gle/abc');
  assert.equal(detail.registration_info, 'Places limitées');
  assert.equal(detail.registration_deadline, inDays(29));
  const card = (await (await send('GET', '/api/events')).json()).find((e: { id: number }) => e.id === id);
  assert.equal(Number(card.registration_required), 1);

  const free = await (await send('POST', '/api/events', { ...event, name: 'Repas libre' })).json();
  assert.equal(Number((await (await send('GET', `/api/events/${free.id}`)).json()).registration_required), 0);
});
