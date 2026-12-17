import { createHash, randomBytes } from 'node:crypto';
import type Database from 'better-sqlite3';
import express from 'express';
import { verifyPassword } from './auth.js';

/* ---------- Schema ---------- */

function addColumn(db: Database.Database, table: string, column: string, definition: string) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[];
  if (!cols.some((c) => c.name === column)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
}

/** Tables and columns for organizers, boosts and the admin. Safe to run on every start. */
export function migrateDashboards(db: Database.Database) {
  addColumn(db, 'events', 'featured_until', 'INTEGER');
  addColumn(db, 'events', 'view_count', 'INTEGER NOT NULL DEFAULT 0');
  db.exec(`
    CREATE TABLE IF NOT EXISTS organizer_requests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT NOT NULL,
      org_name TEXT NOT NULL,
      kind TEXT,
      contact TEXT,
      message TEXT,
      status TEXT NOT NULL DEFAULT 'pending',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      decided_at DATETIME
    );
    CREATE TABLE IF NOT EXISTS boosts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      event_id INTEGER NOT NULL,
      user_id TEXT NOT NULL,
      offer TEXT NOT NULL,
      amount INTEGER NOT NULL,
      days INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      decided_at DATETIME
    );
    CREATE TABLE IF NOT EXISTS admin_sessions (
      token_hash TEXT PRIMARY KEY,
      expires_at INTEGER NOT NULL
    );
  `);
}

/** What an organizer can buy. Paid by Flooz / Mixx, validated by hand in the admin for now. */
export const OFFERS = {
  boost: { label: 'Boost simple', amount: 2000, days: 3 },
  boost_banner: { label: 'Boost + Bannière', amount: 5000, days: 7 },
} as const;
export const BANNER_DESIGN_PRICE = 3000;

const DAY = 86_400_000;
const text = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

export function validateOrganizerRequest(b: Record<string, unknown>): { value: { org_name: string; kind: string; contact: string; message: string } } | { error: string } {
  const org_name = text(b.org_name, 80);
  if (org_name.length < 2) return { error: "Le nom de l'organisation est obligatoire." };
  return { value: { org_name, kind: text(b.kind ?? b.org_kind, 40), contact: text(b.contact, 60), message: text(b.message, 500) } };
}

/* ---------- Organizer space (for signed-in users) ---------- */

export function createOrganizerRouter(db: Database.Database, requireUser: express.RequestHandler) {
  const router = express.Router();
  router.use(requireUser);

  const user = db.prepare('SELECT id, role, account_type FROM users WHERE id = ?');
  const lastRequest = db.prepare('SELECT id, org_name, kind, contact, status, created_at FROM organizer_requests WHERE user_id = ? ORDER BY id DESC LIMIT 1');

  router.get('/me', (req, res) => {
    const u = user.get(req.userId) as { role: string; account_type: string } | undefined;
    if (!u) return res.status(401).json({ error: 'Connecte-toi pour continuer.' });
    const now = Date.now();
    const events = db
      .prepare(
        `SELECT e.id, e.name, e.date, e.time, e.location, e.type, e.view_count,
          CASE WHEN e.featured_until > ? THEN e.featured_until ELSE NULL END AS featured_until,
          (SELECT COUNT(*) FROM participants WHERE event_id = e.id) AS participant_count,
          (SELECT COUNT(*) FROM comments WHERE event_id = e.id) AS comment_count
        FROM events e WHERE e.reporter_email = ? ORDER BY e.date DESC, e.time DESC`,
      )
      .all(now, req.userId);
    const boosts = db
      .prepare('SELECT b.id, b.event_id, e.name AS event_name, b.offer, b.amount, b.days, b.status, b.created_at FROM boosts b JOIN events e ON e.id = b.event_id WHERE b.user_id = ? ORDER BY b.id DESC')
      .all(req.userId);
    res.json({
      role: u.role,
      account_type: u.account_type,
      request: lastRequest.get(req.userId) ?? null,
      events,
      boosts,
      offers: OFFERS,
      banner_design_price: BANNER_DESIGN_PRICE,
      payment_number: process.env.PAYMENT_NUMBER || null,
    });
  });

  router.post('/request', (req, res) => {
    const u = user.get(req.userId) as { role: string };
    const last = lastRequest.get(req.userId) as { status: string } | undefined;
    if (u.role === 'organizer' || last?.status === 'pending') return res.status(409).json({ error: 'Ta demande est déjà en cours ou validée.' });
    const check = validateOrganizerRequest(req.body ?? {});
    if ('error' in check) return res.status(400).json({ error: check.error });
    const { org_name, kind, contact, message } = check.value;
    db.prepare('INSERT INTO organizer_requests (user_id, org_name, kind, contact, message) VALUES (?, ?, ?, ?, ?)').run(req.userId, org_name, kind, contact, message);
    db.prepare("UPDATE users SET account_type = 'organizer' WHERE id = ?").run(req.userId);
    res.status(201).json({ success: true });
  });

  router.post('/boosts', (req, res) => {
    const u = user.get(req.userId) as { role: string };
    if (u.role !== 'organizer') return res.status(403).json({ error: 'Réservé aux organisateurs validés.' });
    const eventId = Number(req.body?.event_id);
    const ev = db.prepare('SELECT reporter_email FROM events WHERE id = ?').get(eventId) as { reporter_email: string } | undefined;
    if (!ev || ev.reporter_email !== req.userId) return res.status(403).json({ error: "Tu ne peux promouvoir que tes propres événements." });
    const offerKey = req.body?.offer as keyof typeof OFFERS;
    const offer = OFFERS[offerKey];
    if (!offer || !Object.hasOwn(OFFERS, offerKey)) return res.status(400).json({ error: 'Offre inconnue.' });
    if (db.prepare("SELECT 1 FROM boosts WHERE event_id = ? AND status = 'pending'").get(eventId)) return res.status(409).json({ error: 'Une promotion est déjà en attente pour cet événement.' });
    const amount = offer.amount + (offerKey === 'boost_banner' && req.body?.with_design === true ? BANNER_DESIGN_PRICE : 0);
    const info = db.prepare('INSERT INTO boosts (event_id, user_id, offer, amount, days) VALUES (?, ?, ?, ?, ?)').run(eventId, req.userId, offerKey, amount, offer.days);
    res.status(201).json({ id: Number(info.lastInsertRowid), offer: offerKey, amount, days: offer.days, status: 'pending' });
  });

  return router;
}

/* ---------- Admin ---------- */

export interface AdminConfig {
  adminEmail?: string;
  adminPasswordHash?: string;
}

const ADMIN_COOKIE = 'mvd_admin';
const ADMIN_HOURS = 12;
const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

function readCookie(header: string | undefined, name: string): string | null {
  for (const part of (header ?? '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim() || null;
  }
  return null;
}

function adminCookie(value: string, maxAge: number): string {
  const secure = process.env.NODE_ENV === 'production' || process.env.VERCEL ? '; Secure' : '';
  return `${ADMIN_COOKIE}=${value}; HttpOnly; SameSite=Strict; Path=/api/admin; Max-Age=${maxAge}${secure}`;
}

export function createAdminRouter(db: Database.Database, config: AdminConfig) {
  const router = express.Router();
  const email = config.adminEmail?.trim().toLowerCase();
  const hash = config.adminPasswordHash?.trim();
  const fails = new Map<string, number[]>();

  router.use((_req, res, next) => {
    if (!email || !hash) return res.status(503).json({ error: "L'administration n'est pas configurée sur ce serveur." });
    next();
  });

  router.post('/login', async (req, res) => {
    const now = Date.now();
    const key = req.ip ?? 'unknown';
    const recent = (fails.get(key) ?? []).filter((t) => now - t < 15 * 60_000);
    if (recent.length >= 5) return res.status(429).json({ error: "Trop d'essais, réessaie dans quelques minutes." });
    const given = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const ok = (await verifyPassword(password, hash!)) && given === email;
    if (!ok) {
      fails.set(key, [...recent, now]);
      return res.status(401).json({ error: 'Email ou mot de passe incorrect.' });
    }
    fails.delete(key);
    const token = randomBytes(32).toString('base64url');
    db.prepare('DELETE FROM admin_sessions WHERE expires_at <= ?').run(now);
    db.prepare('INSERT INTO admin_sessions (token_hash, expires_at) VALUES (?, ?)').run(sha256(token), now + ADMIN_HOURS * 3_600_000);
    res.setHeader('Set-Cookie', adminCookie(token, ADMIN_HOURS * 3600));
    res.json({ email });
  });

  router.post('/logout', (req, res) => {
    const token = readCookie(req.headers.cookie, ADMIN_COOKIE);
    if (token) db.prepare('DELETE FROM admin_sessions WHERE token_hash = ?').run(sha256(token));
    res.setHeader('Set-Cookie', adminCookie('', 0));
    res.json({ success: true });
  });

  // Everything below needs the admin session.
  router.use((req, res, next) => {
    const token = readCookie(req.headers.cookie, ADMIN_COOKIE);
    const row = token ? db.prepare('SELECT 1 FROM admin_sessions WHERE token_hash = ? AND expires_at > ?').get(sha256(token), Date.now()) : null;
    if (!row) return res.status(401).json({ error: 'Session admin expirée, reconnecte-toi.' });
    next();
  });

  const count = (sql: string, ...params: unknown[]) => (db.prepare(sql).get(...params) as { n: number }).n;

  router.get('/me', (_req, res) => res.json({ email }));

  router.get('/stats', (_req, res) => {
    const today = new Date().toISOString().slice(0, 10);
    res.json({
      users: count('SELECT COUNT(*) n FROM users'),
      new_users_7d: count("SELECT COUNT(*) n FROM users WHERE created_at >= datetime('now', '-7 days')"),
      organizers: count("SELECT COUNT(*) n FROM users WHERE role = 'organizer'"),
      pending_organizers: count("SELECT COUNT(*) n FROM organizer_requests WHERE status = 'pending'"),
      events: count('SELECT COUNT(*) n FROM events'),
      upcoming_events: count('SELECT COUNT(*) n FROM events WHERE date >= ?', today),
      featured_events: count('SELECT COUNT(*) n FROM events WHERE featured_until > ?', Date.now()),
      participants: count('SELECT COUNT(*) n FROM participants'),
      comments: count('SELECT COUNT(*) n FROM comments'),
      chat_messages: count('SELECT COUNT(*) n FROM chat_messages'),
      reports: count('SELECT COUNT(*) n FROM reports'),
      pending_boosts: count("SELECT COUNT(*) n FROM boosts WHERE status = 'pending'"),
      revenue: count("SELECT COALESCE(SUM(amount), 0) n FROM boosts WHERE status = 'approved'"),
    });
  });

  router.get('/users', (_req, res) => {
    res.json(
      db
        .prepare(
          `SELECT u.id, u.pseudo, u.phone, u.real_name, u.verified, u.account_type, u.role, u.created_at,
            (SELECT COUNT(*) FROM events WHERE reporter_email = u.id) AS events_count,
            (SELECT COUNT(*) FROM participants WHERE user_email = u.id) AS going_count
          FROM users u ORDER BY u.created_at DESC`,
        )
        .all(),
    );
  });

  router.patch('/users/:id', (req, res) => {
    const u = db.prepare('SELECT id FROM users WHERE id = ?').get(req.params.id);
    if (!u) return res.status(404).json({ error: 'Utilisateur introuvable.' });
    if (typeof req.body?.verified === 'boolean') db.prepare('UPDATE users SET verified = ? WHERE id = ?').run(req.body.verified ? 1 : 0, req.params.id);
    if (typeof req.body?.organizer === 'boolean') db.prepare('UPDATE users SET role = ? WHERE id = ?').run(req.body.organizer ? 'organizer' : 'user', req.params.id);
    res.json({ success: true });
  });

  router.get('/events', (_req, res) => {
    res.json(
      db
        .prepare(
          `SELECT e.id, e.name, e.date, e.time, e.location, e.type, e.food_certainty, e.view_count, e.created_at,
            CASE WHEN e.featured_until > ? THEN e.featured_until ELSE NULL END AS featured_until,
            u.pseudo AS host_name,
            (SELECT COUNT(*) FROM participants WHERE event_id = e.id) AS participant_count,
            (SELECT COUNT(*) FROM comments WHERE event_id = e.id) AS comment_count,
            (SELECT COUNT(*) FROM reports WHERE event_id = e.id) AS report_count
          FROM events e LEFT JOIN users u ON u.id = e.reporter_email ORDER BY e.date DESC, e.time DESC`,
        )
        .all(Date.now()),
    );
  });

  router.delete('/events/:id', (req, res) => {
    const id = req.params.id;
    db.transaction(() => {
      for (const t of ['participants', 'comments', 'reports', 'boosts']) db.prepare(`DELETE FROM ${t} WHERE event_id = ?`).run(id);
      db.prepare('DELETE FROM events WHERE id = ?').run(id);
    })();
    res.json({ success: true });
  });

  router.post('/events/:id/feature', (req, res) => {
    const days = Math.min(30, Math.max(1, Math.round(Number(req.body?.days) || 3)));
    db.prepare('UPDATE events SET featured_until = MAX(COALESCE(featured_until, 0), ?) + ? WHERE id = ?').run(Date.now(), days * DAY, req.params.id);
    res.json({ success: true });
  });

  router.delete('/events/:id/feature', (req, res) => {
    db.prepare('UPDATE events SET featured_until = NULL WHERE id = ?').run(req.params.id);
    res.json({ success: true });
  });

  router.get('/reports', (_req, res) => {
    res.json(
      db
        .prepare(
          `SELECT r.id, r.event_id, r.reason, r.created_at, e.name AS event_name, u.pseudo AS reporter_name
          FROM reports r JOIN events e ON e.id = r.event_id LEFT JOIN users u ON u.id = r.user_email ORDER BY r.id DESC`,
        )
        .all(),
    );
  });

  router.delete('/reports/:id', (req, res) => {
    db.prepare('DELETE FROM reports WHERE id = ?').run(req.params.id);
    res.json({ success: true });
  });

  router.get('/organizer-requests', (_req, res) => {
    res.json(
      db
        .prepare(
          `SELECT o.id, o.user_id, o.org_name, o.kind, o.contact, o.message, o.status, o.created_at, u.pseudo, u.phone, u.real_name, u.verified
          FROM organizer_requests o JOIN users u ON u.id = o.user_id ORDER BY (o.status = 'pending') DESC, o.id DESC`,
        )
        .all(),
    );
  });

  router.post('/organizer-requests/:id', (req, res) => {
    const status = req.body?.status;
    if (status !== 'approved' && status !== 'refused') return res.status(400).json({ error: 'Statut invalide.' });
    const r = db.prepare('SELECT user_id FROM organizer_requests WHERE id = ?').get(req.params.id) as { user_id: string } | undefined;
    if (!r) return res.status(404).json({ error: 'Demande introuvable.' });
    db.transaction(() => {
      db.prepare('UPDATE organizer_requests SET status = ?, decided_at = CURRENT_TIMESTAMP WHERE id = ?').run(status, req.params.id);
      db.prepare('UPDATE users SET role = ? WHERE id = ?').run(status === 'approved' ? 'organizer' : 'user', r.user_id);
    })();
    res.json({ success: true });
  });

  router.get('/boosts', (_req, res) => {
    res.json(
      db
        .prepare(
          `SELECT b.id, b.event_id, b.offer, b.amount, b.days, b.status, b.created_at, e.name AS event_name, u.pseudo, u.phone
          FROM boosts b JOIN events e ON e.id = b.event_id JOIN users u ON u.id = b.user_id ORDER BY (b.status = 'pending') DESC, b.id DESC`,
        )
        .all(),
    );
  });

  router.post('/boosts/:id', (req, res) => {
    const status = req.body?.status;
    if (status !== 'approved' && status !== 'refused') return res.status(400).json({ error: 'Statut invalide.' });
    const b = db.prepare('SELECT event_id, days, status FROM boosts WHERE id = ?').get(req.params.id) as { event_id: number; days: number; status: string } | undefined;
    if (!b) return res.status(404).json({ error: 'Promotion introuvable.' });
    if (b.status !== 'pending') return res.status(409).json({ error: 'Déjà traitée.' });
    db.transaction(() => {
      db.prepare('UPDATE boosts SET status = ?, decided_at = CURRENT_TIMESTAMP WHERE id = ?').run(status, req.params.id);
      if (status === 'approved') db.prepare('UPDATE events SET featured_until = MAX(COALESCE(featured_until, 0), ?) + ? WHERE id = ?').run(Date.now(), b.days * DAY, b.event_id);
    })();
    res.json({ success: true });
  });

  return router;
}
