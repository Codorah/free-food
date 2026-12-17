import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import type Database from 'better-sqlite3';
import express from 'express';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      /** Account id of the signed-in user, set by `session`. */
      userId?: string;
    }
  }
}

/* ---------- Validation ---------- */

/**
 * Normalises a phone number typed by hand. Eight digits are a Togolese number
 * (+228); "00" stands for "+"; otherwise "+" and 8 to 15 digits.
 */
export function normalizePhone(raw: string): string | null {
  const compact = String(raw ?? '').replace(/[\s.\-()]/g, '');
  if (/^\d{8}$/.test(compact)) return `+228${compact}`;
  const intl = compact.startsWith('00') ? `+${compact.slice(2)}` : compact;
  return /^\+\d{8,15}$/.test(intl) ? intl : null;
}

export interface SignupInput {
  phone: string;
  password: string;
  pseudo: string;
  /** Required, but private: never shown to other people. */
  realName: string;
  deviceId: string | null;
}

const DEVICE_ID_RE = /^u_[a-z0-9]{6,24}$/;

export function validateSignup(body: unknown): { ok: true; value: SignupInput } | { ok: false; error: string } {
  if (!body || typeof body !== 'object') return { ok: false, error: 'Requête invalide.' };
  const b = body as Record<string, unknown>;
  const phone = normalizePhone(typeof b.phone === 'string' ? b.phone : '');
  if (!phone) return { ok: false, error: 'Numéro de téléphone invalide.' };
  const password = typeof b.password === 'string' ? b.password : '';
  if (password.length < 8) return { ok: false, error: 'Le mot de passe doit faire au moins 8 caractères.' };
  if (password.length > 200) return { ok: false, error: 'Mot de passe trop long.' };
  const pseudo = typeof b.pseudo === 'string' ? b.pseudo.trim() : '';
  if (pseudo.length < 2 || pseudo.length > 30) return { ok: false, error: 'Ton pseudo doit faire entre 2 et 30 caractères.' };
  const realName = typeof b.real_name === 'string' ? b.real_name.trim() : '';
  if (realName.length < 2) return { ok: false, error: 'Ton nom réel est obligatoire (il ne sera pas visible par les autres).' };
  if (realName.length > 60) return { ok: false, error: 'Le nom réel doit faire 60 caractères maximum.' };
  const deviceId = typeof b.device_id === 'string' && DEVICE_ID_RE.test(b.device_id) ? b.device_id : null;
  return { ok: true, value: { phone, password, pseudo, realName, deviceId } };
}

/* ---------- Passwords ---------- */

const KEY_LEN = 64;

export function hashPassword(password: string): string {
  const salt = randomBytes(16);
  const hash = scryptSync(password, salt, KEY_LEN);
  return `scrypt$${salt.toString('hex')}$${hash.toString('hex')}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [scheme, saltHex, hashHex] = String(stored).split('$');
  if (scheme !== 'scrypt' || !saltHex || !hashHex || !/^[0-9a-f]+$/.test(saltHex + hashHex)) return false;
  const expected = Buffer.from(hashHex, 'hex');
  if (expected.length !== KEY_LEN) return false;
  const actual = scryptSync(password, Buffer.from(saltHex, 'hex'), KEY_LEN);
  return timingSafeEqual(actual, expected);
}

/* ---------- Sessions & routes ---------- */

export interface PublicUser {
  id: string;
  phone: string;
  pseudo: string;
  real_name: string | null;
  verified: boolean;
}

interface UserRow {
  id: string;
  phone: string;
  password_hash: string;
  pseudo: string;
  real_name: string | null;
  verified: number;
}

export const SESSION_COOKIE = 'mvd_session';
const SESSION_DAYS = 30;
const MAX_FAILS = 5;
const FAIL_WINDOW_MS = 15 * 60 * 1000;
const BAD_LOGIN = 'Numéro ou mot de passe incorrect';
const TOO_MANY = "Trop d'essais, réessaie dans quelques minutes.";
export const NEED_ACCOUNT = 'Connecte-toi pour continuer.';

const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');
const toPublic = (u: UserRow): PublicUser => ({ id: u.id, phone: u.phone, pseudo: u.pseudo, real_name: u.real_name, verified: Boolean(u.verified) });

function readCookie(header: string | undefined, name: string): string | null {
  for (const part of (header ?? '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim());
  }
  return null;
}

function cookieHeader(value: string, maxAge: number): string {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  return `${SESSION_COOKIE}=${value}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAge}${secure}`;
}

export function createAuth(db: Database.Database) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      phone TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      pseudo TEXT NOT NULL,
      real_name TEXT,
      verified INTEGER NOT NULL DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id),
      expires_at INTEGER NOT NULL
    );
  `);

  const byId = db.prepare('SELECT * FROM users WHERE id = ?');
  const byPhone = db.prepare('SELECT * FROM users WHERE phone = ?');
  const insertUser = db.prepare('INSERT INTO users (id, phone, password_hash, pseudo, real_name) VALUES (?, ?, ?, ?, ?)');
  const insertSession = db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)');
  const sessionUser = db.prepare('SELECT user_id FROM sessions WHERE token_hash = ? AND expires_at > ?');
  const deleteSession = db.prepare('DELETE FROM sessions WHERE token_hash = ?');
  const purgeSessions = db.prepare('DELETE FROM sessions WHERE expires_at <= ?');

  /** Failed login timestamps per normalised phone number. */
  const fails = new Map<string, number[]>();
  const recentFails = (phone: string, now: number) => (fails.get(phone) ?? []).filter((t) => now - t < FAIL_WINDOW_MS);

  const openSession = (res: express.Response, userId: string) => {
    const token = randomBytes(32).toString('base64url');
    insertSession.run(sha256(token), userId, Date.now() + SESSION_DAYS * 86_400_000);
    res.setHeader('Set-Cookie', cookieHeader(token, SESSION_DAYS * 86_400));
  };

  const session: express.RequestHandler = (req, _res, next) => {
    const token = readCookie(req.headers.cookie, SESSION_COOKIE);
    if (token) {
      const row = sessionUser.get(sha256(token), Date.now()) as { user_id: string } | undefined;
      if (row) req.userId = row.user_id;
    }
    next();
  };

  const requireUser: express.RequestHandler = (req, res, next) => {
    if (!req.userId) return res.status(401).json({ error: NEED_ACCOUNT });
    next();
  };

  const router = express.Router();

  router.post('/signup', (req, res) => {
    const check = validateSignup(req.body);
    if ('error' in check) return res.status(400).json({ error: check.error });
    const { phone, password, pseudo, realName, deviceId } = check.value;
    if (byPhone.get(phone)) return res.status(409).json({ error: 'Ce numéro a déjà un compte.' });
    // Reuse this phone's anonymous id so its history (events, "J'y vais", comments) follows the account.
    const id = deviceId && !byId.get(deviceId) ? deviceId : `u_${randomBytes(9).toString('base64url').toLowerCase().replace(/[^a-z0-9]/g, '0').slice(0, 12)}`;
    insertUser.run(id, phone, hashPassword(password), pseudo, realName);
    openSession(res, id);
    res.status(201).json(toPublic(byId.get(id) as UserRow));
  });

  router.post('/login', (req, res) => {
    const phone = normalizePhone(typeof req.body?.phone === 'string' ? req.body.phone : '');
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const now = Date.now();
    const key = phone ?? 'invalid';
    const recent = recentFails(key, now);
    if (recent.length >= MAX_FAILS) return res.status(429).json({ error: TOO_MANY });
    const user = phone ? (byPhone.get(phone) as UserRow | undefined) : undefined;
    if (!user || !verifyPassword(password, user.password_hash)) {
      fails.set(key, [...recent, now]);
      return res.status(401).json({ error: BAD_LOGIN });
    }
    fails.delete(key);
    purgeSessions.run(now);
    openSession(res, user.id);
    res.json(toPublic(user));
  });

  router.post('/logout', (req, res) => {
    const token = readCookie(req.headers.cookie, SESSION_COOKIE);
    if (token) deleteSession.run(sha256(token));
    res.setHeader('Set-Cookie', cookieHeader('', 0));
    res.json({ success: true });
  });

  router.get('/me', (req, res) => {
    const user = req.userId ? (byId.get(req.userId) as UserRow | undefined) : undefined;
    res.json(user ? toPublic(user) : null);
  });

  router.patch('/me', requireUser, (req, res) => {
    const user = byId.get(req.userId) as UserRow;
    let pseudo = user.pseudo;
    let realName = user.real_name;
    if (req.body?.pseudo !== undefined) {
      pseudo = typeof req.body.pseudo === 'string' ? req.body.pseudo.trim() : '';
      if (pseudo.length < 2 || pseudo.length > 30) return res.status(400).json({ error: 'Ton pseudo doit faire entre 2 et 30 caractères.' });
    }
    if (req.body?.real_name !== undefined) {
      const raw = typeof req.body.real_name === 'string' ? req.body.real_name.trim() : '';
      if (raw.length < 2) return res.status(400).json({ error: 'Ton nom réel est obligatoire (il ne sera pas visible par les autres).' });
      if (raw.length > 60) return res.status(400).json({ error: 'Le nom réel doit faire 60 caractères maximum.' });
      realName = raw;
    }
    db.prepare('UPDATE users SET pseudo = ?, real_name = ? WHERE id = ?').run(pseudo, realName, user.id);
    res.json(toPublic(byId.get(user.id) as UserRow));
  });

  return { router, session, requireUser };
}
