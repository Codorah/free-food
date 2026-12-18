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

// Fake admin for tests only.
const ADMIN_EMAIL = 'admin@example.test';
const ADMIN_PASSWORD = 'test-admin-pass';

let server: Server;
let base = '';
let admin = '';
const u: Record<string, string> = {};

// Only the first bytes matter: the server checks the real type, never the name.
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(200, 7)]);
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(200, 3)]);

function send(method: string, p: string, body?: unknown, cookie = '') {
  return fetch(base + p, { method, headers: { 'Content-Type': 'application/json', cookie }, body: body === undefined ? undefined : JSON.stringify(body) });
}
const cookieOf = (res: Response) => (res.headers.get('set-cookie') ?? '').split(';')[0];
const json = async (res: Response | Promise<Response>) => (await res).json();

function submit(cookie: string, parts: { doc_type?: string; document?: Buffer; selfie?: Buffer }) {
  const form = new FormData();
  if (parts.doc_type) form.append('doc_type', parts.doc_type);
  if (parts.document) form.append('document', new Blob([parts.document]), 'doc.jpg');
  if (parts.selfie) form.append('selfie', new Blob([parts.selfie]), 'selfie.jpg');
  return fetch(base + '/api/identity', { method: 'POST', headers: { cookie }, body: form });
}

before(async () => {
  const app = express();
  await registerApi(app, sqliteDb(new Database(':memory:')), os.tmpdir(), { adminEmail: ADMIN_EMAIL, adminPasswordHash: await hashPassword(ADMIN_PASSWORD) });
  await new Promise<void>((r) => (server = app.listen(0, () => r())));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  for (const [i, n] of ['Kafui', 'Sena'].entries()) {
    const res = await send('POST', '/api/auth/signup', { phone: `9700000${i}`, password: 'motdepasse1', pseudo: n, first_name: n, last_name: 'AMEGAH', accept_rules: true });
    assert.equal(res.status, 201);
    u[n] = cookieOf(res);
  }
  admin = cookieOf(await send('POST', '/api/admin/login', { email: ADMIN_EMAIL, password: ADMIN_PASSWORD }));
});
after(() => server.close());

test('identity: status needs an account and starts at « none »', async () => {
  assert.equal((await send('GET', '/api/identity')).status, 401);
  assert.deepEqual(await json(send('GET', '/api/identity', undefined, u.Kafui)), { status: 'none' });
});

test('identity: both photos, a known document and real images are required', async () => {
  assert.equal((await submit(u.Kafui, { doc_type: 'cni', document: JPEG })).status, 400);
  assert.equal((await submit(u.Kafui, { doc_type: 'carte de cantine', document: JPEG, selfie: JPEG })).status, 400);
  const fake = await submit(u.Kafui, { doc_type: 'cni', document: Buffer.from('<html>not a photo</html>'), selfie: JPEG });
  assert.equal(fake.status, 400);
  assert.match((await fake.json()).error, /JPEG, PNG ou WebP/);
  const big = await submit(u.Kafui, { doc_type: 'cni', document: Buffer.concat([JPEG, Buffer.alloc(3 * 1024 * 1024)]), selfie: JPEG });
  assert.equal(big.status, 413);
  assert.equal((await submit('', { doc_type: 'cni', document: JPEG, selfie: JPEG })).status, 401);
});

test('identity: one request at a time, refused with a reason, then sent again', async () => {
  assert.equal((await submit(u.Kafui, { doc_type: 'cni', document: JPEG, selfie: PNG })).status, 201);
  assert.equal((await submit(u.Kafui, { doc_type: 'cni', document: JPEG, selfie: PNG })).status, 409);
  const mine = await json(send('GET', '/api/identity', undefined, u.Kafui));
  assert.equal(mine.status, 'pending');
  assert.equal(mine.doc_type, 'cni');

  // Admin list: who and which document, never the image bytes in the JSON.
  assert.equal((await send('GET', '/api/admin/identity')).status, 401);
  const list = await json(send('GET', '/api/admin/identity', undefined, admin));
  assert.equal(list.length, 1);
  assert.equal(list[0].first_name, 'Kafui');
  assert.equal(list[0].last_name, 'AMEGAH');
  assert.equal(list[0].doc_type, 'cni');
  assert.equal(JSON.stringify(list).includes('document":{'), false);
  const id = list[0].id;
  assert.equal((await json(send('GET', '/api/admin/stats', undefined, admin))).pending_identity, 1);

  // The photos: admin only, never cached, never run as a page.
  assert.equal((await send('GET', `/api/admin/identity/${id}/document`)).status, 401);
  const doc = await send('GET', `/api/admin/identity/${id}/document`, undefined, admin);
  assert.equal(doc.status, 200);
  assert.equal(doc.headers.get('content-type'), 'image/jpeg');
  assert.match(doc.headers.get('cache-control') ?? '', /no-store/);
  assert.equal(doc.headers.get('x-content-type-options'), 'nosniff');
  assert.deepEqual(Buffer.from(await doc.arrayBuffer()), JPEG);
  assert.equal((await send('GET', `/api/admin/identity/${id}/selfie`, undefined, admin)).headers.get('content-type'), 'image/png');
  assert.equal((await send('GET', `/api/admin/identity/${id}/passport`, undefined, admin)).status, 404);

  assert.equal((await send('POST', `/api/admin/identity/${id}/refuse`, { reason: '' }, admin)).status, 400);
  assert.equal((await send('POST', `/api/admin/identity/${id}/refuse`, { reason: 'Photo floue ou illisible' }, admin)).status, 200);
  assert.deepEqual(await json(send('GET', '/api/identity', undefined, u.Kafui)), { status: 'refused', doc_type: 'cni', reason: 'Photo floue ou illisible' });
  // The photos are erased as soon as the team has decided.
  assert.equal((await send('GET', `/api/admin/identity/${id}/document`, undefined, admin)).status, 404);
  assert.equal((await json(send('GET', '/api/admin/identity', undefined, admin))).length, 0);

  assert.equal((await submit(u.Kafui, { doc_type: 'passeport', document: JPEG, selfie: JPEG })).status, 201);
});

test('identity: approval gives the badge and erases the photos', async () => {
  assert.equal((await submit(u.Sena, { doc_type: 'electeur', document: JPEG, selfie: JPEG })).status, 201);
  const list = await json(send('GET', '/api/admin/identity', undefined, admin));
  const sena = list.find((r: { first_name: string }) => r.first_name === 'Sena');
  assert.equal((await send('POST', `/api/admin/identity/${sena.id}/approve`, {}, admin)).status, 200);
  assert.equal((await json(send('GET', '/api/auth/me', undefined, u.Sena))).verified, true);
  assert.equal((await json(send('GET', '/api/identity', undefined, u.Sena))).status, 'approved');
  assert.equal((await send('GET', `/api/admin/identity/${sena.id}/selfie`, undefined, admin)).status, 404);
  // Already verified: nothing more to send.
  const again = await submit(u.Sena, { doc_type: 'cni', document: JPEG, selfie: JPEG });
  assert.equal(again.status, 409);
  assert.match((await again.json()).error, /déjà vérifiée/);
  // Deciding twice is refused.
  assert.equal((await send('POST', `/api/admin/identity/${sena.id}/refuse`, { reason: 'Autre' }, admin)).status, 404);
});

test('identity: verifying by hand in « Utilisateurs » closes the request and erases its photos', async () => {
  const res = await send('POST', '/api/auth/signup', { phone: '97000009', password: 'motdepasse1', pseudo: 'Yawa', first_name: 'Yawa', last_name: 'KODJO', accept_rules: true });
  const cookie = cookieOf(res);
  const userId = (await res.json()).id;
  assert.equal((await submit(cookie, { doc_type: 'cni', document: JPEG, selfie: JPEG })).status, 201);
  const id = (await json(send('GET', '/api/admin/identity', undefined, admin))).find((r: { user_id: string }) => r.user_id === userId).id;
  assert.equal((await send('PATCH', `/api/admin/users/${userId}`, { verified: true }, admin)).status, 200);
  assert.equal((await json(send('GET', '/api/admin/identity', undefined, admin))).some((r: { id: number }) => r.id === id), false);
  assert.equal((await send('GET', `/api/admin/identity/${id}/document`, undefined, admin)).status, 404);
  assert.equal((await json(send('GET', '/api/identity', undefined, cookie))).status, 'approved');
});
