import { createHash, randomBytes } from 'node:crypto';
import express from 'express';
import { verifyPassword } from './auth.js';
import { deleteContent, dismissReports, isTarget, reportGroups } from './community.js';
import type { Db } from './db.js';
import { registerIdentityAdmin } from './identity.js';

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

/** Removes an event and everything attached to it. */
async function deleteEvent(db: Db, id: number): Promise<void> {
  await db.tx(async (t) => {
    await t.run("DELETE FROM reactions WHERE target_type = 'comment' AND target_id IN (SELECT id FROM comments WHERE event_id = ?)", id);
    for (const table of ['participants', 'comments', 'reports', 'boosts']) await t.run(`DELETE FROM ${table} WHERE event_id = ?`, id);
    await t.run('DELETE FROM events WHERE id = ?', id);
  });
}

/* ---------- Organizer space (for signed-in users) ---------- */

export function createOrganizerRouter(db: Db, requireUser: express.RequestHandler, requireActive: express.RequestHandler = (_q, _s, next) => next()) {
  const router = express.Router();
  router.use(requireUser);

  const user = (id: string) => db.get<{ role: string; account_type: string }>('SELECT id, role, account_type FROM users WHERE id = ?', id);
  const lastRequest = (id: string) =>
    db.get<{ status: string }>('SELECT id, org_name, kind, contact, status, created_at FROM organizer_requests WHERE user_id = ? ORDER BY id DESC LIMIT 1', id);

  router.get('/me', async (req, res) => {
    const u = await user(req.userId!);
    if (!u) return res.status(401).json({ error: 'Connecte-toi pour continuer.' });
    const now = Date.now();
    const events = await db.all(
        `SELECT e.id, e.name, e.date, e.time, e.location, e.type, e.view_count,
          CASE WHEN e.featured_until > ? THEN e.featured_until ELSE NULL END AS featured_until,
          (SELECT COUNT(*) FROM participants WHERE event_id = e.id) AS participant_count,
          (SELECT COUNT(*) FROM comments WHERE event_id = e.id AND hidden = 0) AS comment_count
        FROM events e WHERE e.reporter_email = ? ORDER BY e.date DESC, e.time DESC`,
      now,
      req.userId,
    );
    const boosts = await db.all(
      'SELECT b.id, b.event_id, e.name AS event_name, b.offer, b.amount, b.days, b.status, b.created_at FROM boosts b JOIN events e ON e.id = b.event_id WHERE b.user_id = ? ORDER BY b.id DESC',
      req.userId,
    );
    res.json({
      role: u.role,
      account_type: u.account_type,
      request: (await lastRequest(req.userId!)) ?? null,
      events,
      boosts,
      offers: OFFERS,
      banner_design_price: BANNER_DESIGN_PRICE,
      payment_number: process.env.PAYMENT_NUMBER || null,
    });
  });

  // The host cancels their own event. Someone else's event answers « introuvable », like a missing one.
  router.delete('/events/:id', async (req, res) => {
    const id = /^\d{1,9}$/.test(req.params.id) ? Number(req.params.id) : 0;
    if (!id || !(await db.get('SELECT 1 AS x FROM events WHERE id = ? AND reporter_email = ?', id, req.userId))) return res.status(404).json({ error: 'Événement introuvable.' });
    await deleteEvent(db, id);
    res.json({ success: true });
  });

  router.post('/request', async (req, res) => {
    const u = (await user(req.userId!))!;
    const last = await lastRequest(req.userId!);
    if (u.role === 'organizer' || last?.status === 'pending') return res.status(409).json({ error: 'Ta demande est déjà en cours ou validée.' });
    const check = validateOrganizerRequest(req.body ?? {});
    if ('error' in check) return res.status(400).json({ error: check.error });
    const { org_name, kind, contact, message } = check.value;
    await db.tx(async (t) => {
      await t.run('INSERT INTO organizer_requests (user_id, org_name, kind, contact, message) VALUES (?, ?, ?, ?, ?)', req.userId, org_name, kind, contact, message);
      await t.run("UPDATE users SET account_type = 'organizer' WHERE id = ?", req.userId);
    });
    res.status(201).json({ success: true });
  });

  // A suspended account can't push its content forward.
  router.post('/boosts', requireActive, async (req, res) => {
    const u = (await user(req.userId!))!;
    if (u.role !== 'organizer') return res.status(403).json({ error: 'Réservé aux organisateurs validés.' });
    const eventId = Number(req.body?.event_id);
    const ev = Number.isInteger(eventId) && eventId > 0 ? await db.get<{ reporter_email: string; date: string }>('SELECT reporter_email, date FROM events WHERE id = ?', eventId) : undefined;
    if (!ev || ev.reporter_email !== req.userId) return res.status(403).json({ error: "Tu ne peux promouvoir que tes propres événements." });
    // Today in Lomé (UTC+0): an event from an earlier day can no longer be put forward.
    if (ev.date < new Date().toISOString().slice(0, 10)) return res.status(409).json({ error: 'Cet événement est déjà passé : il ne peut plus être mis à la une.' });
    const offerKey = req.body?.offer as keyof typeof OFFERS;
    const offer = OFFERS[offerKey];
    if (!offer || !Object.hasOwn(OFFERS, offerKey)) return res.status(400).json({ error: 'Offre inconnue.' });
    if (await db.get("SELECT 1 AS x FROM boosts WHERE event_id = ? AND status = 'pending'", eventId)) return res.status(409).json({ error: 'Une promotion est déjà en attente pour cet événement.' });
    const amount = offer.amount + (offerKey === 'boost_banner' && req.body?.with_design === true ? BANNER_DESIGN_PRICE : 0);
    const id = await db.insert('INSERT INTO boosts (event_id, user_id, offer, amount, days) VALUES (?, ?, ?, ?, ?)', eventId, req.userId, offerKey, amount, offer.days);
    res.status(201).json({ id, offer: offerKey, amount, days: offer.days, status: 'pending' });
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

export function createAdminRouter(db: Db, config: AdminConfig) {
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
    await db.run('DELETE FROM admin_sessions WHERE expires_at <= ?', now);
    await db.run('INSERT INTO admin_sessions (token_hash, expires_at) VALUES (?, ?)', sha256(token), now + ADMIN_HOURS * 3_600_000);
    res.setHeader('Set-Cookie', adminCookie(token, ADMIN_HOURS * 3600));
    res.json({ email });
  });

  router.post('/logout', async (req, res) => {
    const token = readCookie(req.headers.cookie, ADMIN_COOKIE);
    if (token) await db.run('DELETE FROM admin_sessions WHERE token_hash = ?', sha256(token));
    res.setHeader('Set-Cookie', adminCookie('', 0));
    res.json({ success: true });
  });

  // Everything below needs the admin session.
  router.use(async (req, res, next) => {
    const token = readCookie(req.headers.cookie, ADMIN_COOKIE);
    const row = token ? await db.get('SELECT 1 AS x FROM admin_sessions WHERE token_hash = ? AND expires_at > ?', sha256(token), Date.now()) : null;
    if (!row) return res.status(401).json({ error: 'Session admin expirée, reconnecte-toi.' });
    next();
  });

  // Ids of events, reports, requests and boosts are numbers: anything else is simply not found.
  router.param('id', (req, res, next, id: string) => {
    if (req.path.startsWith('/users/') || /^\d{1,9}$/.test(id)) return next();
    res.status(404).json({ error: 'Introuvable.' });
  });

  const count = async (sql: string, ...params: unknown[]) => Number((await db.get<{ n: number }>(sql, ...params))!.n);

  router.get('/me', (_req, res) => res.json({ email }));

  // Identity checks: ID photo + selfie, approved or refused by hand.
  registerIdentityAdmin(router, db);

  router.get('/stats', async (_req, res) => {
    const today = new Date().toISOString().slice(0, 10);
    const weekAgo = new Date(Date.now() - 7 * DAY).toISOString().replace('T', ' ').slice(0, 19);
    const all = await Promise.all([
      count('SELECT COUNT(*) AS n FROM users'),
      count('SELECT COUNT(*) AS n FROM users WHERE created_at >= ?', weekAgo),
      count("SELECT COUNT(*) AS n FROM users WHERE role = 'organizer'"),
      count("SELECT COUNT(*) AS n FROM organizer_requests WHERE status = 'pending'"),
      count('SELECT COUNT(*) AS n FROM events'),
      count('SELECT COUNT(*) AS n FROM events WHERE date >= ?', today),
      count('SELECT COUNT(*) AS n FROM events WHERE featured_until > ?', Date.now()),
      count('SELECT COUNT(*) AS n FROM participants'),
      count('SELECT COUNT(*) AS n FROM comments'),
      count('SELECT COUNT(*) AS n FROM chat_messages'),
      count('SELECT COUNT(*) AS n FROM (SELECT DISTINCT target_type, COALESCE(target_id, event_id) AS t FROM reports) AS reported'),
      count("SELECT COUNT(*) AS n FROM boosts WHERE status = 'pending'"),
      count("SELECT COALESCE(SUM(amount), 0) AS n FROM boosts WHERE status = 'approved'"),
      count("SELECT COUNT(*) AS n FROM identity_checks WHERE status = 'pending'"),
    ]);
    const keys = ['users', 'new_users_7d', 'organizers', 'pending_organizers', 'events', 'upcoming_events', 'featured_events', 'participants', 'comments', 'chat_messages', 'reports', 'pending_boosts', 'revenue', 'pending_identity'];
    res.json(Object.fromEntries(keys.map((k, i) => [k, all[i]])));
  });

  router.get('/users', async (_req, res) => {
    res.json(await db.all(
          `SELECT u.id, u.pseudo, u.phone, u.real_name, u.verified, u.account_type, u.role, u.created_at, u.suspended_until,
            (SELECT COUNT(*) FROM events WHERE reporter_email = u.id) AS events_count,
            (SELECT COUNT(*) FROM participants WHERE user_email = u.id) AS going_count
          FROM users u ORDER BY u.created_at DESC`,
    ));
  });

  router.patch('/users/:id', async (req, res) => {
    const u = await db.get('SELECT id FROM users WHERE id = ?', req.params.id);
    if (!u) return res.status(404).json({ error: 'Utilisateur introuvable.' });
    if (typeof req.body?.verified === 'boolean') {
      await db.run('UPDATE users SET verified = ? WHERE id = ?', req.body.verified ? 1 : 0, req.params.id);
      // Verified by hand: a waiting ID check is settled too, and its photos erased.
      if (req.body.verified) await db.run("UPDATE identity_checks SET status = 'approved', document = NULL, selfie = NULL, decided_at = ? WHERE user_id = ? AND status = 'pending'", Date.now(), req.params.id);
    }
    if (typeof req.body?.organizer === 'boolean') {
      const on = req.body.organizer;
      await db.tx(async (t) => {
        // Role and account type move together, so the app never says « validation en cours » to someone already decided.
        await t.run('UPDATE users SET role = ?, account_type = ? WHERE id = ?', on ? 'organizer' : 'user', on ? 'organizer' : 'user', req.params.id);
        // A request still waiting is settled by this decision.
        await t.run("UPDATE organizer_requests SET status = ?, decided_at = CURRENT_TIMESTAMP WHERE user_id = ? AND status = 'pending'", on ? 'approved' : 'refused', req.params.id);
      });
    }
    // Suspension: N days without posting (0 lifts it).
    const days = req.body?.suspended_days;
    if (typeof days === 'number' && Number.isInteger(days) && days >= 0 && days <= 365) {
      await db.run('UPDATE users SET suspended_until = ? WHERE id = ?', days ? Date.now() + days * DAY : null, req.params.id);
    }
    res.json({ success: true });
  });

  router.get('/events', async (_req, res) => {
    res.json(await db.all(
          `SELECT e.id, e.name, e.date, e.time, e.location, e.type, e.food_certainty, e.view_count, e.created_at,
            CASE WHEN e.featured_until > ? THEN e.featured_until ELSE NULL END AS featured_until,
            u.pseudo AS host_name,
            (SELECT COUNT(*) FROM participants WHERE event_id = e.id) AS participant_count,
            (SELECT COUNT(*) FROM comments WHERE event_id = e.id AND hidden = 0) AS comment_count,
            (SELECT COUNT(*) FROM reports WHERE event_id = e.id AND target_type = 'event') AS report_count
          FROM events e LEFT JOIN users u ON u.id = e.reporter_email ORDER BY e.date DESC, e.time DESC`,
      Date.now(),
    ));
  });

  router.delete('/events/:id', async (req, res) => {
    await deleteEvent(db, Number(req.params.id));
    res.json({ success: true });
  });

  router.post('/events/:id/feature', async (req, res) => {
    const days = Math.min(30, Math.max(1, Math.round(Number(req.body?.days) || 3)));
    const now = Date.now();
    await db.run('UPDATE events SET featured_until = CASE WHEN COALESCE(featured_until, 0) > ? THEN featured_until ELSE ? END + ? WHERE id = ?', now, now, days * DAY, Number(req.params.id));
    res.json({ success: true });
  });

  router.delete('/events/:id/feature', async (req, res) => {
    await db.run('UPDATE events SET featured_until = NULL WHERE id = ?', Number(req.params.id));
    res.json({ success: true });
  });

  router.get('/reports', async (_req, res) => {
    res.json(await reportGroups(db));
  });

  router.post('/reports/dismiss', async (req, res) => {
    const id = Number(req.body?.target_id);
    if (!isTarget(req.body?.target_type) || !Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'Signalement invalide.' });
    await dismissReports(db, req.body.target_type, id);
    res.json({ success: true });
  });

  router.delete('/comments/:id', async (req, res) => {
    await deleteContent(db, 'comment', Number(req.params.id));
    res.json({ success: true });
  });

  router.delete('/chat/:id', async (req, res) => {
    await deleteContent(db, 'chat', Number(req.params.id));
    res.json({ success: true });
  });

  router.get('/organizer-requests', async (_req, res) => {
    res.json(await db.all(
          `SELECT o.id, o.user_id, o.org_name, o.kind, o.contact, o.message, o.status, o.created_at, u.pseudo, u.phone, u.real_name, u.verified
          FROM organizer_requests o JOIN users u ON u.id = o.user_id ORDER BY (o.status = 'pending') DESC, o.id DESC`,
    ));
  });

  router.post('/organizer-requests/:id', async (req, res) => {
    const status = req.body?.status;
    if (status !== 'approved' && status !== 'refused') return res.status(400).json({ error: 'Statut invalide.' });
    const id = Number(req.params.id);
    const r = await db.get<{ user_id: string; status: string }>('SELECT user_id, status FROM organizer_requests WHERE id = ?', id);
    if (!r) return res.status(404).json({ error: 'Demande introuvable.' });
    // An old request (already decided) must not demote or promote anyone again.
    if (r.status !== 'pending') return res.status(409).json({ error: 'Demande déjà traitée.' });
    await db.tx(async (t) => {
      await t.run('UPDATE organizer_requests SET status = ?, decided_at = CURRENT_TIMESTAMP WHERE id = ?', status, id);
      // Refused: back to a personal account (they can ask again from « Devenir organisateur »).
      await t.run('UPDATE users SET role = ?, account_type = ? WHERE id = ?', status === 'approved' ? 'organizer' : 'user', status === 'approved' ? 'organizer' : 'user', r.user_id);
    });
    res.json({ success: true });
  });

  router.get('/boosts', async (_req, res) => {
    res.json(await db.all(
          `SELECT b.id, b.event_id, b.offer, b.amount, b.days, b.status, b.created_at, e.name AS event_name, u.pseudo, u.phone
          FROM boosts b JOIN events e ON e.id = b.event_id JOIN users u ON u.id = b.user_id ORDER BY (b.status = 'pending') DESC, b.id DESC`,
    ));
  });

  router.post('/boosts/:id', async (req, res) => {
    const status = req.body?.status;
    if (status !== 'approved' && status !== 'refused') return res.status(400).json({ error: 'Statut invalide.' });
    const id = Number(req.params.id);
    const b = await db.get<{ event_id: number; days: number; status: string }>('SELECT event_id, days, status FROM boosts WHERE id = ?', id);
    if (!b) return res.status(404).json({ error: 'Promotion introuvable.' });
    if (b.status !== 'pending') return res.status(409).json({ error: 'Déjà traitée.' });
    await db.tx(async (t) => {
      // Only one of two simultaneous clicks wins: the update checks the status again.
      const done = await t.run("UPDATE boosts SET status = ?, decided_at = CURRENT_TIMESTAMP WHERE id = ? AND status = 'pending'", status, id);
      if (done.changes && status === 'approved') {
        const now = Date.now();
        await t.run('UPDATE events SET featured_until = CASE WHEN COALESCE(featured_until, 0) > ? THEN featured_until ELSE ? END + ? WHERE id = ?', now, now, b.days * DAY, b.event_id);
      }
    });
    res.json({ success: true });
  });

  return router;
}
