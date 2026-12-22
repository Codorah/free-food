import { createHash, randomBytes } from 'node:crypto';
import express from 'express';
import { verifyPassword } from './auth.js';
import { deleteContent, dismissReports, isTarget, reportGroups } from './community.js';
import type { Db } from './db.js';
import { registerIdentityAdmin } from './identity.js';
import { cleanCity, notify, registerNotificationsAdmin } from './notifications.js';
import { LIMITS, POSTER_PRICE, PURCHASES, type PurchaseKey, isPro, planUser, today, upcomingCount, upcomingLimit } from './plans.js';

/**
 * What an organizer can buy. Paid by Flooz / Mixx, validated by hand in the admin for now.
 * - Épinglé: the event sits at the top of the home page, in green, for 3 days.
 * - Épinglé + Alerte: 7 days, and everyone in the event's town gets a notification when it starts.
 */
export const OFFERS = {
  boost: { label: 'Épinglé', amount: 2000, days: 3, alert: false },
  boost_alert: { label: 'Épinglé + Alerte', amount: 4000, days: 7, alert: true },
} as const;
type OfferKey = keyof typeof OFFERS;
/** Names of offers that are no longer sold, for the history. */
export const OFFER_LABELS: Record<string, string> = { boost_banner: 'Boost + Bannière', boost: OFFERS.boost.label, boost_alert: OFFERS.boost_alert.label };

const DAY = 86_400_000;
const text = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

export function validateOrganizerRequest(b: Record<string, unknown>): { value: { org_name: string; kind: string; contact: string; message: string } } | { error: string } {
  const org_name = text(b.org_name, 80);
  if (org_name.length < 2) return { error: "Le nom de l'organisation est obligatoire." };
  return { value: { org_name, kind: text(b.kind ?? b.org_kind, 40), contact: text(b.contact, 60), message: text(b.message, 500) } };
}

type Tx = Parameters<Parameters<Db['tx']>[0]>[0];

interface BoostRow {
  event_id: number;
  user_id: string;
  offer: string;
  days: number;
  posters: number;
  city: string | null;
  name: string;
  date: string;
  time: string | null;
  location: string;
}

/** A paid (or included) pin goes live: green at the top, the host is told, and the town too for an alert. */
async function applyBoost(t: Tx, b: BoostRow): Promise<void> {
  const now = Date.now();
  await t.run('UPDATE events SET featured_until = CASE WHEN COALESCE(featured_until, 0) > ? THEN featured_until ELSE ? END + ? WHERE id = ?', now, now, b.days * DAY, b.event_id);
  if (b.posters > 0) await t.run('UPDATE users SET poster_credits = poster_credits + ? WHERE id = ?', b.posters, b.user_id);
  await notify(t, {
    user_id: b.user_id,
    event_id: b.event_id,
    title: `« ${b.name} » est épinglé 📌`,
    body: `Il est en haut de l'accueil pendant ${b.days} jours.` + (b.posters > 0 ? ' Ton affiche est prête à être créée.' : ''),
  });
  // « Épinglé + Alerte »: everyone in the town hears about it.
  if (b.offer === 'boost_alert' || b.offer === 'boost_banner') {
    const when = new Date(`${b.date}T00:00:00Z`).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }) + (b.time ? ` à ${b.time.slice(0, 5).replace(':', 'h')}` : '');
    await notify(t, { city: b.city, event_id: b.event_id, title: `📌 ${b.name}`, body: `${when} · ${b.location}` });
  }
}

const BOOST_ROW = 'SELECT b.event_id, b.user_id, b.offer, b.days, b.posters, b.status, b.city, e.name, e.date, e.time, e.location FROM boosts b JOIN events e ON e.id = b.event_id WHERE b.id = ?';

/** Removes an event and everything attached to it. */
async function deleteEvent(db: Db, id: number): Promise<void> {
  await db.tx(async (t) => {
    await t.run("DELETE FROM reactions WHERE target_type = 'comment' AND target_id IN (SELECT id FROM comments WHERE event_id = ?)", id);
    // Its notifications go too: a town alert must not lead to a page that no longer exists.
    for (const table of ['participants', 'comments', 'reports', 'boosts', 'notifications']) await t.run(`DELETE FROM ${table} WHERE event_id = ?`, id);
    await t.run('DELETE FROM events WHERE id = ?', id);
  });
}

/* ---------- Organizer space (for signed-in users) ---------- */

export function createOrganizerRouter(
  db: Db,
  requireUser: express.RequestHandler,
  requireActive: express.RequestHandler = (_q, _s, next) => next(),
  // Only photos uploaded to our own store (see photos.ts) can become a poster.
  isOurPhoto: (url: string) => boolean = (url) => /^\/uploads\/[\w-]+\.[a-z]+$/.test(url),
) {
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
        `SELECT e.id, e.name, e.date, e.time, e.location, e.type, e.view_count, e.latitude, e.longitude, e.poster_url, e.studio_poster,
          CASE WHEN e.featured_until > ? THEN e.featured_until ELSE NULL END AS featured_until,
          (SELECT COUNT(*) FROM participants WHERE event_id = e.id) AS participant_count,
          (SELECT COUNT(*) FROM comments WHERE event_id = e.id AND hidden = 0) AS comment_count
        FROM events e WHERE e.reporter_email = ? ORDER BY e.date DESC, e.time DESC`,
      now,
      req.userId,
    );
    const boosts = await db.all(
      'SELECT b.id, b.event_id, e.name AS event_name, b.offer, b.amount, b.days, b.status, b.city, b.posters, b.created_at FROM boosts b JOIN events e ON e.id = b.event_id WHERE b.user_id = ? ORDER BY b.id DESC',
      req.userId,
    );
    const purchases = await db.all('SELECT id, item, amount, status, created_at FROM purchases WHERE user_id = ? ORDER BY id DESC LIMIT 20', req.userId);
    const p = (await planUser(db, req.userId!))!;
    // Honest numbers for the offers page: how many people the app reaches today.
    const members = Number((await db.get<{ n: number }>('SELECT COUNT(*) AS n FROM users'))!.n);
    res.json({
      role: u.role,
      account_type: u.account_type,
      request: (await lastRequest(req.userId!)) ?? null,
      events,
      boosts,
      offers: OFFERS,
      offer_labels: OFFER_LABELS,
      purchases,
      prices: PURCHASES,
      poster_price: POSTER_PRICE,
      plan: {
        pro: isPro(p),
        pro_until: p.pro_until ? Number(p.pro_until) : null,
        poster_credits: Number(p.poster_credits),
        alert_credits: Number(p.alert_credits),
        upcoming: await upcomingCount(db, req.userId!),
        upcoming_limit: upcomingLimit(p),
        limits: LIMITS,
      },
      members,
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

  // New poster for my own event (made in the poster studio, or a new photo).
  // One poster credit per event (the first one is offered); changing it again for the same event is free; Pro is unlimited.
  router.patch('/events/:id/poster', requireActive, async (req, res) => {
    const id = /^\d{1,9}$/.test(req.params.id) ? Number(req.params.id) : 0;
    const ev = id ? await db.get('SELECT 1 AS x FROM events WHERE id = ? AND reporter_email = ?', id, req.userId) : undefined;
    if (!ev) return res.status(404).json({ error: 'Événement introuvable.' });
    const p = (await planUser(db, req.userId!))!;
    if (p.role !== 'organizer') return res.status(403).json({ error: "Le studio d'affiches est réservé aux organisateurs validés." });
    const url = typeof req.body?.poster_url === 'string' ? req.body.poster_url.trim() : '';
    if (!url || !isOurPhoto(url)) return res.status(400).json({ error: 'Photo invalide.' });
    const NO_CREDIT = 'no-credit';
    const ok = await db
      .tx(async (t) => {
        // Only the request that flips studio_poster from 0 to 1 pays: a double tap never costs two posters.
        const first = (await t.run('UPDATE events SET poster_url = ?, studio_poster = 1 WHERE id = ? AND studio_poster = 0', url, id)).changes > 0;
        if (!first) return void (await t.run('UPDATE events SET poster_url = ? WHERE id = ?', url, id));
        if (isPro(p)) return;
        if (!(await t.run('UPDATE users SET poster_credits = poster_credits - 1 WHERE id = ? AND poster_credits > 0', req.userId)).changes) throw new Error(NO_CREDIT);
      })
      .then(
        () => true,
        (err) => {
          if (err instanceof Error && err.message === NO_CREDIT) return false;
          throw err;
        },
      );
    if (!ok) return res.status(402).json({ error: `Plus d'affiche disponible : prends 1 affiche (${PURCHASES.poster.amount} F) ou le pack de ${PURCHASES.poster_pack.posters} (${PURCHASES.poster_pack.amount} F).` });
    res.json({ success: true, poster_url: url });
  });

  // Pro, one poster or a pack: paid by Flooz / Mixx, then validated by the team.
  router.post('/purchases', requireActive, async (req, res) => {
    const u = (await user(req.userId!))!;
    if (u.role !== 'organizer') return res.status(403).json({ error: 'Réservé aux organisateurs validés.' });
    const item = req.body?.item;
    if (typeof item !== 'string' || !Object.hasOwn(PURCHASES, item)) return res.status(400).json({ error: 'Achat inconnu.' });
    if (await db.get("SELECT 1 AS x FROM purchases WHERE user_id = ? AND item = ? AND status = 'pending'", req.userId, item)) {
      return res.status(409).json({ error: "Ce paiement est déjà en attente de vérification par l'équipe." });
    }
    const { amount } = PURCHASES[item as PurchaseKey];
    const id = await db.insert('INSERT INTO purchases (user_id, item, amount) VALUES (?, ?, ?)', req.userId, item, amount);
    res.status(201).json({ id, item, amount, status: 'pending' });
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
    if (ev.date < today()) return res.status(409).json({ error: 'Cet événement est déjà passé : il ne peut plus être mis à la une.' });
    // Older app versions still ask for « boost_banner »: it became « Épinglé + Alerte ».
    const asked = req.body?.offer === 'boost_banner' ? 'boost_alert' : req.body?.offer;
    if (typeof asked !== 'string' || !Object.hasOwn(OFFERS, asked)) return res.status(400).json({ error: 'Offre inconnue.' });
    const offerKey = asked as OfferKey;
    const offer = OFFERS[offerKey];
    if (await db.get("SELECT 1 AS x FROM boosts WHERE event_id = ? AND status = 'pending'", eventId)) return res.status(409).json({ error: 'Une promotion est déjà en attente pour cet événement.' });
    // The alert goes to the event's town (worked out by the app from the pin).
    const city = offer.alert ? cleanCity(req.body?.city) : null;
    if (offer.alert && !city) return res.status(400).json({ error: "Choisis la ville qui recevra l'alerte." });
    const p = (await planUser(db, req.userId!))!;
    // Pro includes one « Épinglé + Alerte » a month: it goes live at once, nothing to pay.
    if (offerKey === 'boost_alert' && Number(p.alert_credits) > 0) {
      const id = await db.tx(async (t) => {
        if (!(await t.run('UPDATE users SET alert_credits = alert_credits - 1 WHERE id = ? AND alert_credits > 0', req.userId)).changes) return 0;
        const newId = await t.insert("INSERT INTO boosts (event_id, user_id, offer, amount, days, city, status, decided_at) VALUES (?, ?, ?, 0, ?, ?, 'approved', CURRENT_TIMESTAMP)", eventId, req.userId, offerKey, offer.days, city);
        await applyBoost(t, (await t.get<BoostRow>(BOOST_ROW, newId))!);
        return newId;
      });
      if (id) return res.status(201).json({ id, offer: offerKey, amount: 0, days: offer.days, city, status: 'approved', included: true });
    }
    // « + 1 affiche » (older apps: « with_design »): not needed with Pro, where posters are unlimited.
    const posters = (req.body?.with_poster === true || req.body?.with_design === true) && !isPro(p) ? 1 : 0;
    const amount = offer.amount + posters * POSTER_PRICE;
    const id = await db.insert('INSERT INTO boosts (event_id, user_id, offer, amount, days, city, posters) VALUES (?, ?, ?, ?, ?, ?, ?)', eventId, req.userId, offerKey, amount, offer.days, city, posters);
    res.status(201).json({ id, offer: offerKey, amount, days: offer.days, city, posters, status: 'pending' });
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
  // Announcements to a town or to everyone (the bell in the app).
  registerNotificationsAdmin(router, db);

  router.get('/stats', async (_req, res) => {
    const today = new Date().toISOString().slice(0, 10);
    const weekAgo = new Date(Date.now() - 7 * DAY).toISOString().replace('T', ' ').slice(0, 19);
    const monthAgo = new Date(Date.now() - 30 * DAY).toISOString().replace('T', ' ').slice(0, 19);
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
      count("SELECT (SELECT COALESCE(SUM(amount), 0) FROM boosts WHERE status = 'approved') + (SELECT COALESCE(SUM(amount), 0) FROM purchases WHERE status = 'approved') AS n"),
      count("SELECT COUNT(*) AS n FROM identity_checks WHERE status = 'pending'"),
      count(
        "SELECT (SELECT COALESCE(SUM(amount), 0) FROM boosts WHERE status = 'approved' AND created_at >= ?) + (SELECT COALESCE(SUM(amount), 0) FROM purchases WHERE status = 'approved' AND created_at >= ?) AS n",
        monthAgo,
        monthAgo,
      ),
      count("SELECT COUNT(*) AS n FROM boosts WHERE status = 'approved' AND amount > 0"),
      count("SELECT COUNT(*) AS n FROM purchases WHERE status = 'pending'"),
      count("SELECT COUNT(*) AS n FROM users WHERE role = 'organizer' AND pro_until > ?", Date.now()),
    ]);
    const keys = ['users', 'new_users_7d', 'organizers', 'pending_organizers', 'events', 'upcoming_events', 'featured_events', 'participants', 'comments', 'chat_messages', 'reports', 'pending_boosts', 'revenue', 'pending_identity', 'revenue_30d', 'paid_boosts', 'pending_purchases', 'pro_organizers'];
    res.json(Object.fromEntries(keys.map((k, i) => [k, all[i]])));
  });

  router.get('/users', async (_req, res) => {
    res.json(await db.all(
          `SELECT u.id, u.pseudo, u.phone, u.real_name, u.verified, u.account_type, u.role, u.created_at, u.suspended_until, u.pro_until, u.poster_credits,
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
      await notify(
        t,
        status === 'approved'
          ? { user_id: r.user_id, title: 'Ton organisation est validée ✅', body: 'Le badge « Organisateur vérifié » apparaît sur tes événements. Tu peux maintenant les épingler.' }
          : { user_id: r.user_id, title: "Ta demande d'organisateur n'a pas été retenue", body: 'Tu peux refaire une demande avec plus de détails depuis ton profil.' },
      );
      // Refused: back to a personal account (they can ask again from « Devenir organisateur »).
      await t.run('UPDATE users SET role = ?, account_type = ? WHERE id = ?', status === 'approved' ? 'organizer' : 'user', status === 'approved' ? 'organizer' : 'user', r.user_id);
    });
    res.json({ success: true });
  });

  router.get('/boosts', async (_req, res) => {
    res.json(await db.all(
          `SELECT b.id, b.event_id, b.offer, b.amount, b.days, b.status, b.city, b.posters, b.created_at, e.name AS event_name, e.date AS event_date, u.pseudo, u.phone
          FROM boosts b JOIN events e ON e.id = b.event_id JOIN users u ON u.id = b.user_id ORDER BY (b.status = 'pending') DESC, b.id DESC`,
    ));
  });

  router.post('/boosts/:id', async (req, res) => {
    const status = req.body?.status;
    if (status !== 'approved' && status !== 'refused') return res.status(400).json({ error: 'Statut invalide.' });
    const id = Number(req.params.id);
    const b = await db.get<BoostRow & { status: string }>(BOOST_ROW, id);
    if (!b) return res.status(404).json({ error: 'Promotion introuvable.' });
    if (b.status !== 'pending') return res.status(409).json({ error: 'Déjà traitée.' });
    await db.tx(async (t) => {
      // Only one of two simultaneous clicks wins: the update checks the status again.
      const done = await t.run("UPDATE boosts SET status = ?, decided_at = CURRENT_TIMESTAMP WHERE id = ? AND status = 'pending'", status, id);
      if (!done.changes) return;
      if (status === 'refused') {
        await notify(t, { user_id: b.user_id, event_id: b.event_id, title: `Promotion non activée pour « ${b.name} »`, body: "Le paiement n'a pas été retrouvé. Contacte l'équipe si tu as bien payé." });
        return;
      }
      await applyBoost(t, b);
    });
    res.json({ success: true });
  });

  router.get('/purchases', async (_req, res) => {
    res.json(await db.all(
          `SELECT p.id, p.user_id, p.item, p.amount, p.status, p.created_at, u.pseudo, u.phone, u.pro_until, u.poster_credits
          FROM purchases p JOIN users u ON u.id = p.user_id ORDER BY (p.status = 'pending') DESC, p.id DESC LIMIT 200`,
    ));
  });

  // Payment found: Pro adds 30 days (and the month's included alert), posters add credits.
  router.post('/purchases/:id', async (req, res) => {
    const status = req.body?.status;
    if (status !== 'approved' && status !== 'refused') return res.status(400).json({ error: 'Statut invalide.' });
    const id = Number(req.params.id);
    const p = await db.get<{ user_id: string; item: string; status: string }>('SELECT user_id, item, status FROM purchases WHERE id = ?', id);
    if (!p) return res.status(404).json({ error: 'Achat introuvable.' });
    if (p.status !== 'pending') return res.status(409).json({ error: 'Déjà traité.' });
    const item = Object.hasOwn(PURCHASES, p.item) ? PURCHASES[p.item as PurchaseKey] : null;
    await db.tx(async (t) => {
      const done = await t.run("UPDATE purchases SET status = ?, decided_at = CURRENT_TIMESTAMP WHERE id = ? AND status = 'pending'", status, id);
      if (!done.changes) return;
      if (status === 'refused' || !item) {
        await notify(t, { user_id: p.user_id, title: `${item?.label ?? 'Achat'} : paiement non retrouvé`, body: "Contacte l'équipe si tu as bien payé, avec la référence du paiement." });
        return;
      }
      const now = Date.now();
      if (item.days) {
        await t.run(
          'UPDATE users SET pro_until = CASE WHEN COALESCE(pro_until, 0) > ? THEN pro_until ELSE ? END + ?, alert_credits = alert_credits + 1 WHERE id = ?',
          now,
          now,
          item.days * DAY,
          p.user_id,
        );
        await notify(t, { user_id: p.user_id, title: 'Tu es Organisateur Pro ⭐', body: 'Événements et affiches illimités, et un « Épinglé + Alerte » offert ce mois-ci.' });
      } else {
        await t.run('UPDATE users SET poster_credits = poster_credits + ? WHERE id = ?', item.posters, p.user_id);
        await notify(t, { user_id: p.user_id, title: item.posters > 1 ? `${item.posters} affiches ajoutées 🎨` : '1 affiche ajoutée 🎨', body: "Crée-les depuis « Mes événements », dans l'espace organisateur." });
      }
    });
    res.json({ success: true });
  });

  return router;
}
