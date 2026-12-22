import type express from 'express';
import type { Db } from './db.js';

/**
 * In-app notifications (the bell). Two kinds of rows:
 * - personal (user_id set): « Ton événement est épinglé », « Ton identité est vérifiée »…
 * - for everyone in a town (user_id null, city set) or in the whole country (both null):
 *   the « Alerte » of a paid promotion, or an announcement from the team.
 * What has been read is kept on the phone (last id seen), not on the server.
 */
export interface NewNotification {
  user_id?: string | null;
  /** Town id from src/lib/cities.ts (« lome », « kara »…); null with no user = the whole country. */
  city?: string | null;
  event_id?: number | null;
  title: string;
  body?: string | null;
}

/** Town ids are short lowercase words: anything else is ignored. */
export const cleanCity = (v: unknown): string | null => (typeof v === 'string' && /^[a-z]{2,20}$/.test(v) ? v : null);

const KEEP_DAYS = 30;
const DAY = 86_400_000;

export async function notify(db: Db, n: NewNotification): Promise<void> {
  await db.run(
    'INSERT INTO notifications (user_id, city, event_id, title, body, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    n.user_id ?? null,
    n.user_id ? null : cleanCity(n.city),
    n.event_id ?? null,
    n.title.slice(0, 120),
    n.body ? n.body.slice(0, 300) : null,
    Date.now(),
  );
}

/** GET /api/notifications?city=lome — mine, plus those for my town and for everyone, newest first. */
export function registerNotifications(app: express.Express, db: Db) {
  app.get('/api/notifications', async (req, res) => {
    const city = cleanCity(req.query.city);
    const since = Date.now() - KEEP_DAYS * DAY;
    const rows = await db.all(
      `SELECT n.id, n.title, n.body, n.event_id, n.city, n.created_at, (n.user_id IS NOT NULL) AS personal
        FROM notifications n
        WHERE n.created_at > ?
          AND (n.user_id = ? OR (n.user_id IS NULL AND (n.city IS NULL OR n.city = ?)))
        ORDER BY n.id DESC LIMIT 30`,
      since,
      req.userId ?? '',
      city ?? '',
    );
    res.setHeader('Cache-Control', 'no-store');
    res.json(rows);
  });
}

/** Admin: send an announcement to one town or to everyone; list what was sent. */
export function registerNotificationsAdmin(router: express.Router, db: Db) {
  router.get('/notifications', async (_req, res) => {
    res.json(await db.all('SELECT id, title, body, city, event_id, created_at FROM notifications WHERE user_id IS NULL ORDER BY id DESC LIMIT 50'));
  });

  router.post('/notifications', async (req, res) => {
    const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
    const body = typeof req.body?.body === 'string' ? req.body.body.trim() : '';
    if (title.length < 3 || title.length > 120) return res.status(400).json({ error: 'Le titre doit faire entre 3 et 120 caractères.' });
    if (body.length > 300) return res.status(400).json({ error: 'Le message doit faire 300 caractères maximum.' });
    const rawEvent = Number(req.body?.event_id);
    const eventId = Number.isInteger(rawEvent) && rawEvent > 0 ? rawEvent : null;
    if (eventId && !(await db.get('SELECT 1 AS x FROM events WHERE id = ?', eventId))) return res.status(404).json({ error: 'Événement introuvable.' });
    await notify(db, { city: cleanCity(req.body?.city), event_id: eventId, title, body: body || null });
    res.status(201).json({ success: true });
  });
}
