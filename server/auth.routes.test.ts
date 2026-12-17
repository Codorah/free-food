import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import Database from 'better-sqlite3';
import express from 'express';
import { sqliteDb } from './db.ts';
import { createAuth } from './auth.ts';
import { ensureSchema } from './schema.ts';

let server: Server;
let base = '';
const db = new Database(':memory:');
const adb = sqliteDb(db);

before(async () => {
  await ensureSchema(adb);
  const auth = createAuth(adb);
  const app = express();
  app.use(express.json());
  app.use(auth.session);
  app.use('/api/auth', auth.router);
  await new Promise<void>((resolve) => {
    server = app.listen(0, () => resolve());
  });
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(() => server.close());

const post = (path: string, body: unknown, cookie = '') =>
  fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json', cookie }, body: JSON.stringify(body) });
const cookieOf = (res: Response) => (res.headers.get('set-cookie') ?? '').split(';')[0];

test('inscription : cookie de session sécurisé et /me', async () => {
  const res = await post('/api/auth/signup', { phone: '90 00 00 01', password: 'motdepasse1', pseudo: 'Kossi', real_name: 'Nom Réel' });
  assert.equal(res.status, 201);
  const raw = res.headers.get('set-cookie') ?? '';
  assert.match(raw, /mvd_session=/);
  assert.match(raw, /HttpOnly/i);
  assert.match(raw, /SameSite=Lax/i);
  const me = await (await fetch(base + '/api/auth/me', { headers: { cookie: cookieOf(res) } })).json();
  assert.equal(me.pseudo, 'Kossi');
  assert.equal(me.phone, '+22890000001');
  assert.equal(me.verified, false);
  assert.equal('password_hash' in me, false);
});

test("inscription : l'identifiant est toujours choisi par le serveur, jamais repris d'un autre", async () => {
  const a = await (await post('/api/auth/signup', { phone: '90000002', password: 'motdepasse1', pseudo: 'Ama', real_name: 'Nom Réel', device_id: 'u_abc123' })).json();
  assert.notEqual(a.id, 'u_abc123');
  assert.match(a.id, /^u_[a-z0-9]{12}$/);
});

test('inscription : même numéro écrit autrement → 409', async () => {
  assert.equal((await post('/api/auth/signup', { phone: '90 00 00 04', password: 'motdepasse1', pseudo: 'Afi', real_name: 'Nom Réel' })).status, 201);
  const dup = await post('/api/auth/signup', { phone: '+22890000004', password: 'motdepasse1', pseudo: 'Afi2', real_name: 'Nom Réel' });
  assert.equal(dup.status, 409);
  assert.equal((await dup.json()).error, 'Ce numéro a déjà un compte.');
});

test('inscription invalide → 400 avec message', async () => {
  const res = await post('/api/auth/signup', { phone: '90000009', password: 'court', pseudo: 'Edem', real_name: 'Nom Réel' });
  assert.equal(res.status, 400);
  assert.match((await res.json()).error, /8 caractères/);
});

test('connexion : même message pour mauvais mot de passe et numéro inconnu, puis 429', async () => {
  await post('/api/auth/signup', { phone: '90000005', password: 'motdepasse1', pseudo: 'Kafui', real_name: 'Nom Réel' });
  const ok = await post('/api/auth/login', { phone: '90 00 00 05', password: 'motdepasse1' });
  assert.equal(ok.status, 200);
  assert.match(ok.headers.get('set-cookie') ?? '', /mvd_session=/);

  const wrong = await post('/api/auth/login', { phone: '90000005', password: 'mauvais123' });
  const unknown = await post('/api/auth/login', { phone: '99999999', password: 'mauvais123' });
  assert.equal(wrong.status, 401);
  assert.equal(unknown.status, 401);
  const msg = (await wrong.json()).error;
  assert.equal(msg, 'Numéro ou mot de passe incorrect');
  assert.equal((await unknown.json()).error, msg);

  for (let i = 0; i < 4; i++) await post('/api/auth/login', { phone: '90000005', password: 'mauvais123' });
  const blocked = await post('/api/auth/login', { phone: '90000005', password: 'motdepasse1' });
  assert.equal(blocked.status, 429);
  assert.equal((await blocked.json()).error, "Trop d'essais, réessaie dans quelques minutes.");
});

test('déconnexion : la session ne vaut plus rien', async () => {
  const res = await post('/api/auth/signup', { phone: '90000006', password: 'motdepasse1', pseudo: 'Dela', real_name: 'Nom Réel' });
  const cookie = cookieOf(res);
  const out = await post('/api/auth/logout', {}, cookie);
  assert.equal(out.status, 200);
  assert.match(out.headers.get('set-cookie') ?? '', /Max-Age=0/);
  const me = await (await fetch(base + '/api/auth/me', { headers: { cookie } })).json();
  assert.equal(me, null);
});

test('PATCH /me : 401 sans session, met à jour le pseudo avec', async () => {
  const anon = await fetch(base + '/api/auth/me', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: '{"pseudo":"X"}' });
  assert.equal(anon.status, 401);
  const res = await post('/api/auth/signup', { phone: '90000007', password: 'motdepasse1', pseudo: 'Sena', real_name: 'Nom Réel' });
  const patched = await fetch(base + '/api/auth/me', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', cookie: cookieOf(res) },
    body: JSON.stringify({ pseudo: '  Senam ', real_name: 'Senam A.' }),
  });
  assert.equal(patched.status, 200);
  const me = await patched.json();
  assert.equal(me.pseudo, 'Senam');
  assert.equal(me.real_name, 'Senam A.');
  const cleared = await fetch(base + '/api/auth/me', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', cookie: cookieOf(res) },
    body: JSON.stringify({ real_name: '  ' }),
  });
  assert.equal(cleared.status, 400);
  const bad = await fetch(base + '/api/auth/me', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', cookie: cookieOf(res) },
    body: JSON.stringify({ pseudo: 'a', real_name: 'Nom Réel' }),
  });
  assert.equal(bad.status, 400);
});

test('la base ne contient ni mot de passe en clair ni jeton brut', async () => {
  const res = await post('/api/auth/signup', { phone: '90000008', password: 'secretunique42', pseudo: 'Komla', real_name: 'Nom Réel' });
  const token = cookieOf(res).split('=')[1];
  const dump = JSON.stringify([db.prepare('SELECT * FROM users').all(), db.prepare('SELECT * FROM sessions').all()]);
  assert.equal(dump.includes('secretunique42'), false);
  assert.equal(dump.includes(token), false);
});

test('inscription avec prénom et nom : visibles pour soi seul, modifiables', async () => {
  const res = await post('/api/auth/signup', { phone: '+2290197000011', password: 'motdepasse1', pseudo: 'Ablavi', first_name: 'Ablavi', last_name: 'Agbeko' });
  assert.equal(res.status, 201);
  const me = await res.json();
  assert.equal(me.phone, '+2290197000011');
  assert.equal(me.first_name, 'Ablavi');
  assert.equal(me.last_name, 'Agbeko');
  assert.equal(me.real_name, 'Ablavi Agbeko');
  const patched = await (await fetch(base + '/api/auth/me', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', cookie: cookieOf(res) },
    body: JSON.stringify({ first_name: 'Ablavi Sena', last_name: 'Agbeko' }),
  })).json();
  assert.equal(patched.first_name, 'Ablavi Sena');
  assert.equal(patched.real_name, 'Ablavi Sena Agbeko');
  const bad = await fetch(base + '/api/auth/me', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', cookie: cookieOf(res) },
    body: JSON.stringify({ last_name: '' }),
  });
  assert.equal(bad.status, 400);
});
