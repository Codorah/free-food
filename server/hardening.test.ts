import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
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
let db: Database.Database;
const uploadDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mvd-up-'));

function send(method: string, p: string, body?: unknown, withCookie = cookie, extra: Record<string, string> = {}) {
  return fetch(base + p, {
    method,
    headers: { 'Content-Type': 'application/json', cookie: withCookie, ...extra },
    body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
  });
}

async function signup(phone: string, extra: Record<string, unknown> = {}, ip = '10.0.0.1') {
  return send('POST', '/api/auth/signup', { phone, password: 'motdepasse1', pseudo: 'Kossi', real_name: 'Nom Réel', ...extra }, '', { 'x-forwarded-for': ip });
}

before(async () => {
  const app = express();
  db = new Database(':memory:');
  await registerApi(app, sqliteDb(db), uploadDir);
  await new Promise<void>((r) => (server = app.listen(0, () => r())));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const res = await signup('92000001');
  cookie = (res.headers.get('set-cookie') ?? '').split(';')[0];
});
after(() => server.close());

const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8ffff3f0005fe02fea7d6a4a80000000049454e44ae426082', 'hex');

function uploadForm(bytes: Buffer, name: string, type: string) {
  const fd = new FormData();
  fd.append('image', new Blob([bytes], { type }), name);
  return fetch(base + '/api/upload', { method: 'POST', body: fd, headers: { cookie } });
}

const validEvent = { name: 'Buffet', location: 'Tokoin', latitude: 6.15, longitude: 1.21, date: inDays(30), time: '12:00', type: 'Fête', food_certainty: 'confirmed', description: 'Riz' };

/* C1: uploads */
test('upload: a real PNG is stored with a .png name chosen by the server', async () => {
  const res = await uploadForm(PNG, 'photo.html', 'image/png');
  assert.equal(res.status, 200);
  const { url } = await res.json();
  assert.match(url, /^\/uploads\/[\w-]+\.png$/);
  const file = await fetch(base + url);
  assert.equal(file.status, 200);
  assert.equal(file.headers.get('x-content-type-options'), 'nosniff');
  assert.match(file.headers.get('content-security-policy') ?? '', /default-src 'none'/);
});

test('upload: HTML (even labelled as an image) is refused', async () => {
  const html = Buffer.from('<html><script>alert(1)</script></html>');
  assert.equal((await uploadForm(html, 'x.html', 'text/html')).status, 400);
  assert.equal((await uploadForm(html, 'x.png', 'image/png')).status, 400);
  assert.equal(fs.readdirSync(uploadDir).filter((f) => !f.endsWith('.png')).length, 0);
});

test('upload: files over 8 MB are refused', async () => {
  const big = Buffer.concat([PNG, Buffer.alloc(8 * 1024 * 1024 + 10)]);
  const res = await uploadForm(big, 'big.png', 'image/png');
  assert.equal(res.status, 413);
});

test('events: poster_url must be one of our uploads', async () => {
  assert.equal((await send('POST', '/api/events', { ...validEvent, poster_url: 'https://evil.example/pixel.gif' })).status, 400);
  assert.equal((await send('POST', '/api/events', { ...validEvent, poster_url: '/uploads/123-456.png' })).status, 200);
});

/* C2: no claiming of anonymous ids */
test('signup never takes over an id sent by the client', async () => {
  const res = await signup('92000002', { device_id: 'u_victim123456' });
  assert.equal(res.status, 201);
  const user = await res.json();
  assert.notEqual(user.id, 'u_victim123456');
  assert.match(user.id, /^u_[a-z0-9]{12}$/);
});

/* I1: sizes */
test('content length limits', async () => {
  assert.equal((await send('POST', '/api/chat', { content: 'x'.repeat(501) })).status, 400);
  assert.equal((await send('POST', '/api/chat', { content: 'x'.repeat(500) })).status, 200);
  const { id } = await (await send('POST', '/api/events', validEvent)).json();
  assert.equal((await send('POST', `/api/events/${id}/comments`, { content: 'x'.repeat(501) })).status, 400);
  assert.equal((await send('POST', '/api/events', { ...validEvent, name: 'x'.repeat(121) })).status, 400);
  assert.equal((await send('POST', '/api/events', { ...validEvent, name: '' })).status, 400);
  assert.equal((await send('POST', '/api/events', { ...validEvent, description: 'x'.repeat(1001) })).status, 400);
  assert.equal((await send('POST', '/api/events', JSON.stringify({ ...validEvent, description: 'x'.repeat(70_000) }))).status, 413);
});

test('writes on an event that does not exist get 404', async () => {
  assert.equal((await send('POST', '/api/events/99999/join')).status, 404);
  assert.equal((await send('POST', '/api/events/99999/comments', { content: 'hello' })).status, 404);
});

test('one account cannot flood: 429 after 30 writes in a minute', async () => {
  const res = await signup('92000003', {}, '10.0.0.3');
  const c = (res.headers.get('set-cookie') ?? '').split(';')[0];
  let last = 0;
  for (let i = 0; i < 31; i++) last = (await send('POST', '/api/chat', { content: `m${i}` }, c)).status;
  assert.equal(last, 429);
});

/* I4: newest chat messages */
test('chat returns the newest 100 messages, oldest first', async () => {
  const stmt = db.prepare('INSERT INTO chat_messages (user_email, content) VALUES (?, ?)');
  for (let i = 0; i < 120; i++) stmt.run('u_x', `bulk-${i}`);
  const list = await (await send('GET', '/api/chat')).json();
  assert.equal(list.length, 100);
  assert.equal(list.at(-1).content, 'bulk-119');
  assert.equal(list[0].content, 'bulk-20');
});

/* I5: throttling and weak passwords */
test('common passwords are refused at signup', async () => {
  for (const pw of ['12345678', 'password', '00000000', 'aaaaaaaa']) {
    const res = await send('POST', '/api/auth/signup', { phone: '92000009', password: pw, pseudo: 'Yao', real_name: 'Nom Réel' }, '', { 'x-forwarded-for': '10.0.0.9' });
    assert.equal(res.status, 400, pw);
  }
});

test('one address trying many numbers is slowed down', async () => {
  let last = 0;
  for (let i = 0; i < 21; i++) {
    last = (await send('POST', '/api/auth/login', { phone: `930000${String(i).padStart(2, '0')}`, password: 'motdepasse1' }, '', { 'x-forwarded-for': '10.0.0.50' })).status;
  }
  assert.equal(last, 429);
});

test('one address cannot create endless accounts', async () => {
  let last = 0;
  for (let i = 0; i < 11; i++) last = (await signup(`940000${String(i).padStart(2, '0')}`, {}, '10.0.0.60')).status;
  assert.equal(last, 429);
});

test('a malformed session cookie does not break requests', async () => {
  assert.equal((await send('GET', '/api/events', undefined, 'mvd_session=%E0%A4%A')).status, 200);
});
