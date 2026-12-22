import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import Database from 'better-sqlite3';
import express from 'express';
import { sqliteDb } from './db.ts';
import { registerApi } from './api.ts';

/** YYYY-MM-DD, n days from today: tests never go stale with the calendar. */
const inDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

let server: Server;
let base = '';
let cookie = '';
let userId = '';

before(async () => {
  const app = express();
  await registerApi(app, sqliteDb(new Database(':memory:')), os.tmpdir());
  await new Promise<void>((resolve) => {
    server = app.listen(0, () => resolve());
  });
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const res = await send('POST', '/api/auth/signup', { phone: '91000001', password: 'motdepasse1', pseudo: 'Kossi', real_name: 'Nom Réel' });
  cookie = (res.headers.get('set-cookie') ?? '').split(';')[0];
  userId = (await res.json()).id;
});
after(() => server.close());

function send(method: string, path: string, body?: unknown, withCookie = '') {
  return fetch(base + path, {
    method,
    headers: { 'Content-Type': 'application/json', cookie: withCookie },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

const event = {
  name: 'Buffet test',
  location: 'Tokoin',
  latitude: 6.15,
  longitude: 1.21,
  date: inDays(30),
  time: '19:00',
  type: 'Fête',
  food_certainty: 'confirmed',
  reporter_email: 'quelquun_dautre',
};

test('publier : 401 sans compte, identifiant de la session avec', async () => {
  const anon = await send('POST', '/api/events', event);
  assert.equal(anon.status, 401);
  assert.equal((await anon.json()).error, 'Connecte-toi pour continuer.');

  const res = await send('POST', '/api/events', event, cookie);
  assert.equal(res.status, 200);
  const { id } = await res.json();
  const saved = await (await send('GET', `/api/events/${id}`)).json();
  assert.equal(saved.reporter_email, userId);
});

test("J'y vais et commentaires : réservés aux comptes, renvoyés avec le pseudo", async () => {
  const { id } = await (await send('POST', '/api/events', event, cookie)).json();

  assert.equal((await send('POST', `/api/events/${id}/join`, { user_email: 'x' })).status, 401);
  assert.equal((await send('POST', `/api/events/${id}/join`, { user_email: 'x' }, cookie)).status, 200);

  assert.equal((await send('POST', `/api/events/${id}/comments`, { content: 'Salut' })).status, 401);
  assert.equal((await send('POST', `/api/events/${id}/comments`, { content: 'Salut', user_email: 'x' }, cookie)).status, 200);

  const detail = await (await send('GET', `/api/events/${id}`)).json();
  assert.deepEqual(detail.participants, [{ user_email: userId, user_name: 'Kossi' }]);
  // Le nom réel reste privé : jamais renvoyé aux autres.
  assert.equal(JSON.stringify(detail).includes('Nom Réel'), false);
  assert.equal(detail.comments[0].user_email, userId);
  assert.equal(detail.comments[0].user_name, 'Kossi');

  const list = await (await send('GET', '/api/events', undefined, cookie)).json();
  assert.equal(list.find((e: { id: number }) => e.id === id).is_going, 1);

  assert.equal((await send('DELETE', `/api/events/${id}/join`, {})).status, 401);
  assert.equal((await send('DELETE', `/api/events/${id}/join`, {}, cookie)).status, 200);
});

test('discussion : écrire demande un compte, lire non', async () => {
  assert.equal((await send('POST', '/api/chat', { content: 'Bonjour' })).status, 401);
  assert.equal((await send('POST', '/api/chat', { content: 'Bonjour' }, cookie)).status, 200);
  const messages = await (await send('GET', '/api/chat')).json();
  assert.equal(messages.at(-1).user_name, 'Kossi');
});

test('lectures ouvertes et 404 JSON', async () => {
  assert.equal((await send('GET', '/api/events')).status, 200);
  const missing = await send('GET', '/api/nope');
  assert.equal(missing.status, 404);
  assert.equal((await missing.json()).error, 'API endpoint not found');
});
