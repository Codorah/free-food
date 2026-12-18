import { createHash, randomBytes, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import express from 'express';
import type { Db } from './db.js';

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
  /** Required, but private: never shown to other people. « Prénom Nom ». */
  realName: string;
  /** As on the ID card, for identity checks later. Null for accounts made with a single « nom réel ». */
  firstName: string | null;
  lastName: string | null;
  /** Ticked « J'accepte les règles de la communauté ». */
  rulesAccepted: boolean;
  /** What they come for: finding meals ('user') or organizing events ('organizer', validated later by the admin). */
  accountType: 'user' | 'organizer';
  organization: { org_name: string; kind: string } | null;
}

/** Passwords anyone would try first. */
const COMMON_PASSWORDS = new Set(['12345678', '123456789', '1234567890', '87654321', '12341234', '11223344', 'password', 'password1', 'motdepasse', 'azertyuiop', 'qwertyuiop', 'azerty123', 'iloveyou', 'togo2026', 'lome2026']);

export function isWeakPassword(password: string): boolean {
  const p = password.toLowerCase();
  return COMMON_PASSWORDS.has(p) || /^(.)\1+$/.test(p) || '01234567890123456789'.includes(p) || '98765432109876543210'.includes(p);
}

/**
 * Names that would let someone pass for the team (« Équipe Mivadounuu », « Admin »…),
 * the classic set-up for asking people for money. Checked without accents, spaces
 * or look-alike digits, so « M1vad0unuu » counts too.
 */
const RESERVED_PSEUDO = /mivadounuu|midounu|admin|moderat|equipe|staff|officiel/;
const PSEUDO_TAKEN = 'Ce pseudo est réservé à l’équipe Mivadounuu. Choisis-en un autre.';

export function isReservedPseudo(pseudo: string): boolean {
  const flat = pseudo
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/0/g, 'o')
    .replace(/1/g, 'i')
    .replace(/3/g, 'e')
    .replace(/[4@]/g, 'a')
    .replace(/[^a-z]/g, '');
  return RESERVED_PSEUDO.test(flat);
}

/** Prénom + nom as on the ID card: both required, private. */
export function validateNames(first: unknown, last: unknown): { firstName: string; lastName: string; realName: string } | { error: string } {
  const clean = (v: unknown) => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ') : '');
  const firstName = clean(first);
  const lastName = clean(last);
  if (!firstName) return { error: 'Ton prénom est obligatoire (il ne sera pas visible par les autres).' };
  if (!lastName) return { error: 'Ton nom est obligatoire, comme sur ta carte d’identité.' };
  if (firstName.length > 40 || lastName.length > 40) return { error: 'Le prénom et le nom font 40 caractères maximum chacun.' };
  return { firstName, lastName, realName: `${firstName} ${lastName}` };
}

export function validateSignup(body: unknown): { ok: true; value: SignupInput } | { ok: false; error: string } {
  if (!body || typeof body !== 'object') return { ok: false, error: 'Requête invalide.' };
  const b = body as Record<string, unknown>;
  const phone = normalizePhone(typeof b.phone === 'string' ? b.phone : '');
  if (!phone) return { ok: false, error: 'Numéro de téléphone invalide.' };
  const password = typeof b.password === 'string' ? b.password : '';
  if (password.length < 8) return { ok: false, error: 'Le mot de passe doit faire au moins 8 caractères.' };
  if (password.length > 200) return { ok: false, error: 'Mot de passe trop long.' };
  if (isWeakPassword(password)) return { ok: false, error: 'Ce mot de passe est trop facile à deviner, choisis-en un autre.' };
  const pseudo = typeof b.pseudo === 'string' ? b.pseudo.trim() : '';
  if (pseudo.length < 2 || pseudo.length > 30) return { ok: false, error: 'Ton pseudo doit faire entre 2 et 30 caractères.' };
  if (isReservedPseudo(pseudo)) return { ok: false, error: PSEUDO_TAKEN };
  let firstName: string | null = null;
  let lastName: string | null = null;
  let realName: string;
  if (b.first_name !== undefined || b.last_name !== undefined) {
    const names = validateNames(b.first_name, b.last_name);
    if ('error' in names) return { ok: false, error: names.error };
    ({ firstName, lastName, realName } = names);
  } else {
    // Older app versions still send one « nom réel ».
    realName = typeof b.real_name === 'string' ? b.real_name.trim() : '';
    if (realName.length < 2) return { ok: false, error: 'Ton nom réel est obligatoire (il ne sera pas visible par les autres).' };
    if (realName.length > 60) return { ok: false, error: 'Le nom réel doit faire 60 caractères maximum.' };
  }
  const accountType = b.account_type === 'organizer' ? 'organizer' : 'user';
  let organization: SignupInput['organization'] = null;
  if (accountType === 'organizer') {
    const org = typeof b.org_name === 'string' ? b.org_name.trim() : '';
    if (org.length < 2 || org.length > 80) return { ok: false, error: "Le nom de ton organisation est obligatoire (80 caractères maximum)." };
    organization = { org_name: org, kind: typeof b.org_kind === 'string' ? b.org_kind.trim().slice(0, 40) : '' };
  }
  return { ok: true, value: { phone, password, pseudo, realName, firstName, lastName, rulesAccepted: b.accept_rules === true, accountType, organization } };
}

/* ---------- Passwords ---------- */

const KEY_LEN = 64;

const scrypt = promisify(scryptCb) as (password: string, salt: Buffer, keylen: number) => Promise<Buffer>;

/** Async so a login never blocks other requests while hashing. */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const hash = await scrypt(password, salt, KEY_LEN);
  return `scrypt$${salt.toString('hex')}$${hash.toString('hex')}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [scheme, saltHex, hashHex] = String(stored).split('$');
  if (scheme !== 'scrypt' || !saltHex || !hashHex || !/^[0-9a-f]+$/.test(saltHex + hashHex)) return false;
  const expected = Buffer.from(hashHex, 'hex');
  if (expected.length !== KEY_LEN) return false;
  const actual = await scrypt(password, Buffer.from(saltHex, 'hex'), KEY_LEN);
  return timingSafeEqual(actual, expected);
}

/** Hash checked against unknown numbers, so a wrong number takes as long as a wrong password. */
const DUMMY_HASH = `scrypt$${'0'.repeat(32)}$${'0'.repeat(KEY_LEN * 2)}`;

/* ---------- Sessions & routes ---------- */

export interface PublicUser {
  id: string;
  phone: string;
  pseudo: string;
  real_name: string | null;
  first_name: string | null;
  last_name: string | null;
  verified: boolean;
  rules_accepted: boolean;
  /** Until when (ms) the account can't post, after breaking the rules. Null when free. */
  suspended_until: number | null;
  account_type: 'user' | 'organizer';
  /** Validated organizer (badge, boosts). */
  organizer: boolean;
}

interface UserRow {
  id: string;
  phone: string;
  password_hash: string;
  pseudo: string;
  real_name: string | null;
  first_name?: string | null;
  last_name?: string | null;
  verified: number;
  rules_accepted_at?: number | null;
  suspended_until?: number | null;
  account_type?: string;
  role?: string;
}

export const SESSION_COOKIE = 'mvd_session';
const SESSION_DAYS = 30;
const MAX_FAILS = 5;
const FAIL_WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILS_PER_IP = 20;
const MAX_SIGNUPS_PER_IP = 10;
const SIGNUP_WINDOW_MS = 60 * 60 * 1000;
const BAD_LOGIN = 'Numéro ou mot de passe incorrect';
const TOO_MANY = "Trop d'essais, réessaie dans quelques minutes.";
export const NEED_ACCOUNT = 'Connecte-toi pour continuer.';

const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');
const toPublic = (u: UserRow): PublicUser => ({
  id: u.id,
  phone: u.phone,
  pseudo: u.pseudo,
  real_name: u.real_name,
  first_name: u.first_name ?? null,
  last_name: u.last_name ?? null,
  verified: Boolean(u.verified),
  rules_accepted: u.rules_accepted_at != null,
  suspended_until: u.suspended_until && Number(u.suspended_until) > Date.now() ? Number(u.suspended_until) : null,
  account_type: u.account_type === 'organizer' ? 'organizer' : 'user',
  organizer: u.role === 'organizer',
});

function readCookie(header: string | undefined, name: string): string | null {
  for (const part of (header ?? '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) {
      try {
        return decodeURIComponent(part.slice(i + 1).trim());
      } catch {
        return null; // garbled cookie: treat as signed out
      }
    }
  }
  return null;
}

function cookieHeader(value: string, maxAge: number): string {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  return `${SESSION_COOKIE}=${value}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAge}${secure}`;
}

export function createAuth(db: Db, hooks: { onSignup?: (userId: string, input: SignupInput, db: Db) => Promise<void> } = {}) {
  // Tables: see schema.ts (SQLite) and supabase/migrations (Postgres).
  const byId = (id: string) => db.get<UserRow>('SELECT * FROM users WHERE id = ?', id);
  const byPhone = (phone: string) => db.get<UserRow>('SELECT * FROM users WHERE phone = ?', phone);

  /** Recent attempts per key (a phone number or an address), forgotten once old. */
  const buckets = new Map<string, number[]>();
  const recent = (key: string, windowMs: number, now: number) => (buckets.get(key) ?? []).filter((t) => now - t < windowMs);
  const hit = (key: string, windowMs: number, now: number) => {
    buckets.set(key, [...recent(key, windowMs, now), now]);
    if (buckets.size > 20_000) for (const [k, v] of buckets) if (now - v[v.length - 1] > SIGNUP_WINDOW_MS) buckets.delete(k);
  };

  const openSession = async (res: express.Response, userId: string) => {
    const token = randomBytes(32).toString('base64url');
    await db.run('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)', sha256(token), userId, Date.now() + SESSION_DAYS * 86_400_000);
    res.setHeader('Set-Cookie', cookieHeader(token, SESSION_DAYS * 86_400));
  };

  const session: express.RequestHandler = async (req, _res, next) => {
    try {
      const token = readCookie(req.headers.cookie, SESSION_COOKIE);
      if (token) {
        const row = await db.get<{ user_id: string }>('SELECT user_id FROM sessions WHERE token_hash = ? AND expires_at > ?', sha256(token), Date.now());
        if (row) req.userId = row.user_id;
      }
      next();
    } catch (err) {
      next(err);
    }
  };

  const requireUser: express.RequestHandler = (req, res, next) => {
    if (!req.userId) return res.status(401).json({ error: NEED_ACCOUNT });
    next();
  };

  const router = express.Router();

  router.post('/signup', async (req, res) => {
    const now = Date.now();
    const ipKey = `signup:${req.ip}`;
    if (recent(ipKey, SIGNUP_WINDOW_MS, now).length >= MAX_SIGNUPS_PER_IP) return res.status(429).json({ error: TOO_MANY });
    const check = validateSignup(req.body);
    if ('error' in check) return res.status(400).json({ error: check.error });
    const { phone, password, pseudo, realName, firstName, lastName, rulesAccepted, accountType } = check.value;
    if (await byPhone(phone)) return res.status(409).json({ error: 'Ce numéro a déjà un compte.' });
    hit(ipKey, SIGNUP_WINDOW_MS, now);
    // Always a fresh id chosen by the server: an id sent by a client could be someone else's.
    const id = `u_${randomBytes(9).toString('base64url').toLowerCase().replace(/[^a-z0-9]/g, '0').slice(0, 12)}`;
    const hash = await hashPassword(password);
    if (await byPhone(phone)) return res.status(409).json({ error: 'Ce numéro a déjà un compte.' });
    try {
      await db.tx(async (t) => {
        await t.run(
          'INSERT INTO users (id, phone, password_hash, pseudo, real_name, first_name, last_name, rules_accepted_at, account_type) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
          id, phone, hash, pseudo, realName, firstName, lastName, rulesAccepted ? Date.now() : null, accountType,
        );
        await hooks.onSignup?.(id, check.value, t);
      });
    } catch (err) {
      // Two sign-ups with the same number at the same moment: the database keeps only one.
      if (await byPhone(phone)) return res.status(409).json({ error: 'Ce numéro a déjà un compte.' });
      throw err;
    }
    await openSession(res, id);
    res.status(201).json(toPublic((await byId(id))!));
  });

  router.post('/login', async (req, res) => {
    const phone = normalizePhone(typeof req.body?.phone === 'string' ? req.body.phone : '');
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const now = Date.now();
    const phoneKey = `login:${phone ?? 'invalid'}`;
    const ipKey = `login-ip:${req.ip}`;
    if (recent(phoneKey, FAIL_WINDOW_MS, now).length >= MAX_FAILS || recent(ipKey, FAIL_WINDOW_MS, now).length >= MAX_FAILS_PER_IP) {
      return res.status(429).json({ error: TOO_MANY });
    }
    const user = phone ? await byPhone(phone) : undefined;
    const ok = await verifyPassword(password, user?.password_hash ?? DUMMY_HASH);
    if (!user || !ok) {
      hit(phoneKey, FAIL_WINDOW_MS, now);
      hit(ipKey, FAIL_WINDOW_MS, now);
      return res.status(401).json({ error: BAD_LOGIN });
    }
    buckets.delete(phoneKey);
    await db.run('DELETE FROM sessions WHERE expires_at <= ?', now);
    await openSession(res, user.id);
    res.json(toPublic(user));
  });

  router.post('/logout', async (req, res) => {
    const token = readCookie(req.headers.cookie, SESSION_COOKIE);
    if (token) await db.run('DELETE FROM sessions WHERE token_hash = ?', sha256(token));
    res.setHeader('Set-Cookie', cookieHeader('', 0));
    res.json({ success: true });
  });

  router.get('/me', async (req, res) => {
    const user = req.userId ? await byId(req.userId) : undefined;
    res.json(user ? toPublic(user) : null);
  });

  router.patch('/me', requireUser, async (req, res) => {
    const user = (await byId(req.userId!))!;
    let pseudo = user.pseudo;
    let realName = user.real_name;
    let firstName = user.first_name ?? null;
    let lastName = user.last_name ?? null;
    if (req.body?.pseudo !== undefined) {
      pseudo = typeof req.body.pseudo === 'string' ? req.body.pseudo.trim() : '';
      if (pseudo.length < 2 || pseudo.length > 30) return res.status(400).json({ error: 'Ton pseudo doit faire entre 2 et 30 caractères.' });
      // Keeping an old pseudo is fine; choosing a reserved one is not.
      if (pseudo !== user.pseudo && isReservedPseudo(pseudo)) return res.status(400).json({ error: PSEUDO_TAKEN });
    }
    if (req.body?.real_name !== undefined) {
      const raw = typeof req.body.real_name === 'string' ? req.body.real_name.trim() : '';
      if (raw.length < 2) return res.status(400).json({ error: 'Ton nom réel est obligatoire (il ne sera pas visible par les autres).' });
      if (raw.length > 60) return res.status(400).json({ error: 'Le nom réel doit faire 60 caractères maximum.' });
      realName = raw;
    }
    if (req.body?.first_name !== undefined || req.body?.last_name !== undefined) {
      const names = validateNames(req.body.first_name ?? firstName, req.body.last_name ?? lastName);
      if ('error' in names) return res.status(400).json({ error: names.error });
      ({ firstName, lastName, realName } = names);
    }
    // The verified badge vouches for this name: it can't change afterwards (the pseudo can).
    if (user.verified && (realName !== user.real_name || firstName !== (user.first_name ?? null) || lastName !== (user.last_name ?? null))) {
      return res.status(409).json({ error: 'Ton identité est vérifiée : ton prénom et ton nom ne peuvent plus être changés.' });
    }
    await db.run('UPDATE users SET pseudo = ?, real_name = ?, first_name = ?, last_name = ? WHERE id = ?', pseudo, realName, firstName, lastName, user.id);
    res.json(toPublic((await byId(user.id))!));
  });

  /** For posting: a suspended account can still read, not write. Use after requireUser. */
  const requireActive: express.RequestHandler = async (req, res, next) => {
    const row = await db.get<{ suspended_until: number | null }>('SELECT suspended_until FROM users WHERE id = ?', req.userId);
    const until = Number(row?.suspended_until ?? 0);
    if (until > Date.now()) {
      const day = new Date(until).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' });
      return res.status(403).json({ error: `Ton compte est suspendu jusqu'au ${day} : une règle de la communauté n'a pas été respectée.` });
    }
    next();
  };

  return { router, session, requireUser, requireActive };
}
