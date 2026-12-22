import { randomBytes } from 'node:crypto';
import express from 'express';
import multer from 'multer';
import './async-errors.js';
import { createAuth } from './auth.js';
import { type AdminConfig, OFFERS, createAdminRouter, createOrganizerRouter } from './dashboards.js';
import { limitMessage, planUser, plansInfo, upcomingCount, upcomingLimit } from './plans.js';
import type { Db } from './db.js';
import { registerCommunity, reportTarget, withReactions } from './community.js';
import { defaultPhotos, imageExtension, type PhotoStore } from './photos.js';
import { registerIdentity } from './identity.js';
import { registerNotifications } from './notifications.js';

export { imageExtension };
import { ensureSchema } from './schema.js';

/**
 * Every /api route of the app. Reads are open to visitors; anything that writes
 * needs an account, and always uses the signed-in user's id (never one sent by
 * the client).
 */
export async function registerApi(
  app: express.Express,
  db: Db,
  uploadDir: string,
  // Admin login comes from the server's environment (ADMIN_EMAIL, ADMIN_PASSWORD_HASH), never from the code.
  admin: AdminConfig = { adminEmail: process.env.ADMIN_EMAIL, adminPasswordHash: process.env.ADMIN_PASSWORD_HASH },
  // Vercel Blob when BLOB_READ_WRITE_TOKEN is set, otherwise the upload folder.
  photos: PhotoStore = defaultPhotos(uploadDir),
): Promise<void> {
  await ensureSchema(db);

  const auth = createAuth(db, {
    // « J'organise des événements » at sign-up: the request waits for the admin's validation.
    onSignup: async (userId, input, t) => {
      if (!input.organization) return;
      await t.run('INSERT INTO organizer_requests (user_id, org_name, kind) VALUES (?, ?, ?)', userId, input.organization.org_name, input.organization.kind);
    },
  });
  // Photos are kept in memory, checked by their first bytes, then written under a name we choose.
  const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_UPLOAD, files: 1 } }).single('image');

  app.set('trust proxy', process.env.VERCEL ? 1 : false);
  app.use(express.json({ limit: '64kb' }));
  // Uploaded files are only ever images: never let a browser run them as a page.
  app.use(
    '/uploads',
    express.static(uploadDir, {
      setHeaders: (res) => {
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
      },
    }),
  );
  app.use('/api', auth.session);
  app.use('/api/auth', auth.router);
  app.use('/api/organizer', createOrganizerRouter(db, auth.requireUser, auth.requireActive, photos.isOurs));
  app.use('/api/admin', createAdminRouter(db, admin));

  /** A view counts once per visitor and event every 30 minutes (the page refreshes itself on every return to the app). */
  const seen = new Map<string, number>();
  const firstView = (key: string) => {
    const now = Date.now();
    const last = seen.get(key);
    if (last && now - last < VIEW_WINDOW) return false;
    seen.set(key, now);
    if (seen.size > 20_000) for (const [k, t] of seen) if (now - t >= VIEW_WINDOW) seen.delete(k);
    return true;
  };

  /** At most 30 writes per minute per account. */
  const writes = new Map<string, number[]>();
  const writeLimit: express.RequestHandler = (req, res, next) => {
    const now = Date.now();
    const recent = (writes.get(req.userId!) ?? []).filter((t) => now - t < 60_000);
    if (recent.length >= 30) return res.status(429).json({ error: 'Doucement ! Réessaie dans une minute.' });
    recent.push(now);
    writes.set(req.userId!, recent);
    if (writes.size > 10_000) for (const [k, v] of writes) if (now - v[v.length - 1] >= 60_000) writes.delete(k);
    next();
  };
  // Event ids are numbers: anything else is simply not found (Postgres would reject it outright).
  app.param('id', (req, res, next, id: string) => {
    if (/^\d{1,9}$/.test(id)) return next();
    res.status(404).json({ error: 'Événement introuvable.' });
  });
  const needEvent: express.RequestHandler = async (req, res, next) => {
    if (!(await db.get('SELECT 1 AS x FROM events WHERE id = ?', Number(req.params.id)))) return res.status(404).json({ error: 'Événement introuvable.' });
    next();
  };

  app.post('/api/upload', auth.requireUser, auth.requireActive, writeLimit, (req, res) => {
    upload(req, res, (err: unknown) => {
      if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') return res.status(413).json({ error: 'Photo trop lourde (8 Mo maximum).' });
      if (err) return res.status(400).json({ error: 'Envoi de la photo impossible.' });
      if (!req.file) return res.status(400).json({ error: 'Aucune photo reçue.' });
      const ext = imageExtension(req.file.buffer);
      if (!ext) return res.status(400).json({ error: 'Seules les photos JPEG, PNG ou WebP sont acceptées.' });
      const name = `${Date.now()}-${randomBytes(6).toString('hex')}.${ext}`;
      photos
        .save(name, req.file.buffer, ext === 'jpg' ? 'image/jpeg' : `image/${ext}`)
        .then((url) => res.json({ url }))
        .catch((e) => {
          console.error('Upload Error:', e);
          res.status(502).json({ error: "La photo n'a pas pu être enregistrée, réessaie." });
        });
    });
  });

  app.get('/api/events', async (req, res) => {
    const user = req.userId ?? (typeof req.query.user === 'string' ? req.query.user : '');
    const events = await db.all(
        `SELECT e.*,
        (SELECT COUNT(*) FROM participants WHERE event_id = e.id) as participant_count,
        (SELECT COUNT(*) FROM comments WHERE event_id = e.id AND hidden = 0) as comment_count,
        EXISTS(SELECT 1 FROM participants WHERE event_id = e.id AND user_email = ?) as is_going,
        (COALESCE(e.featured_until, 0) > ?) as featured,
        (SELECT role = 'organizer' FROM users WHERE id = e.reporter_email) as host_organizer
        FROM events e
        ORDER BY date ASC, time ASC`,
      user,
      Date.now(),
    );
    res.json(events);
  });

  app.get('/api/events/:id', async (req, res) => {
    const id = Number(req.params.id);
    const event = await db.get(
      `SELECT e.*, (COALESCE(e.featured_until, 0) > ?) as featured, u.pseudo AS host_name, (u.role = 'organizer') AS host_organizer
        FROM events e LEFT JOIN users u ON u.id = e.reporter_email WHERE e.id = ?`,
      Date.now(),
      id,
    );
    if (!event) return res.status(404).json({ error: 'Event not found' });
    const counted = req.userId !== (event as { reporter_email?: string }).reporter_email && firstView(`${id}:${req.userId ?? `ip:${req.ip}`}`);
    const [, participants, comments] = await Promise.all([
      counted ? db.run('UPDATE events SET view_count = view_count + 1 WHERE id = ?', id) : null,
      db.all('SELECT p.user_email, u.pseudo AS user_name FROM participants p LEFT JOIN users u ON u.id = p.user_email WHERE p.event_id = ?', id),
      db.all<{ id: number }>(
        'SELECT c.*, u.pseudo AS user_name FROM comments c LEFT JOIN users u ON u.id = c.user_email WHERE c.event_id = ? AND c.hidden = 0 ORDER BY c.created_at DESC, c.id DESC',
        id,
      ),
    ]);
    res.json({ ...event, participants, comments: await withReactions(db, 'comment', comments, req.userId) });
  });

  app.post('/api/events', auth.requireUser, auth.requireActive, writeLimit, async (req, res) => {
    const check = validateEvent(req.body, photos.isOurs);
    if ('error' in check) return res.status(400).json({ error: check.error });
    const { name, location, latitude, longitude, date, time, type, food_certainty, description, poster_url } = check.value;
    const r = check.value;
    const u = await planUser(db, req.userId!);
    // « Sur inscription » sends people to an outside link: only validated organizers may ask for it.
    if (r.registration_required && u?.role !== 'organizer') return res.status(403).json({ error: 'Les événements sur inscription sont réservés aux organisateurs vérifiés.' });
    const limit = upcomingLimit(u);
    if (limit !== null && (await upcomingCount(db, req.userId!)) >= limit) return res.status(409).json({ error: limitMessage(u, limit), limit });
    try {
      const id = await db.insert(
        `INSERT INTO events (name, location, latitude, longitude, date, time, type, food_certainty, description, poster_url, reporter_email,
            registration_required, registration_url, registration_info, registration_deadline)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        name, location, latitude, longitude, date, time, type || 'Divers', food_certainty || 'unknown', description ?? null, poster_url ?? null, req.userId,
        r.registration_required ? 1 : 0, r.registration_url, r.registration_info, r.registration_deadline,
      );
      res.json({ id });
    } catch (err: any) {
      console.error('Save Event Error:', err);
      res.status(500).json({ error: "L'événement n'a pas pu être enregistré." });
    }
  });

  app.post('/api/events/:id/join', auth.requireUser, needEvent, async (req, res) => {
    // A second tap (or two at once) changes nothing: the database keeps one row per person and event.
    await db.run('INSERT INTO participants (event_id, user_email) VALUES (?, ?) ON CONFLICT DO NOTHING', Number(req.params.id), req.userId);
    res.json({ success: true });
  });

  app.delete('/api/events/:id/join', auth.requireUser, async (req, res) => {
    await db.run('DELETE FROM participants WHERE event_id = ? AND user_email = ?', Number(req.params.id), req.userId);
    res.json({ success: true });
  });

  app.post('/api/events/:id/comments', auth.requireUser, auth.requireActive, writeLimit, needEvent, async (req, res) => {
    const content = cleanText(req.body?.content, 500);
    if ('error' in content) return res.status(400).json({ error: content.error });
    await db.run('INSERT INTO comments (event_id, user_email, content) VALUES (?, ?, ?)', Number(req.params.id), req.userId, content.value);
    res.json({ success: true });
  });

  // Older app versions report events here; a second report from the same person is simply a no-op.
  app.post('/api/events/:id/report', auth.requireUser, writeLimit, needEvent, async (req, res) => {
    const result = await reportTarget(db, 'event', Number(req.params.id), req.userId!, req.body?.reason);
    if ('error' in result && result.status !== 409) return res.status(result.status).json({ error: result.error });
    res.json({ success: true });
  });

  app.get('/api/chat', async (req, res) => {
    const messages = await db.all<{ id: number }>(
      'SELECT * FROM (SELECT m.*, u.pseudo AS user_name FROM chat_messages m LEFT JOIN users u ON u.id = m.user_email WHERE m.hidden = 0 ORDER BY m.id DESC LIMIT 100) AS latest ORDER BY id ASC',
    );
    res.json(await withReactions(db, 'chat', messages, req.userId));
  });

  app.post('/api/chat', auth.requireUser, auth.requireActive, writeLimit, async (req, res) => {
    const content = cleanText(req.body?.content, 500);
    if ('error' in content) return res.status(400).json({ error: content.error });
    await db.run('INSERT INTO chat_messages (user_email, content) VALUES (?, ?)', req.userId, content.value);
    res.json({ success: true });
  });

  // Real numbers for the offers page (« N membres »): never estimates.
  app.get('/api/community-stats', async (_req, res) => {
    const n = async (sql: string, ...p: unknown[]) => Number((await db.get<{ n: number }>(sql, ...p))!.n);
    const today = new Date().toISOString().slice(0, 10);
    const [members, organizers, upcoming] = await Promise.all([
      n('SELECT COUNT(*) AS n FROM users'),
      n("SELECT COUNT(*) AS n FROM users WHERE role = 'organizer'"),
      n('SELECT COUNT(*) AS n FROM events WHERE date >= ?', today),
    ]);
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.json({ members, organizers, upcoming_events: upcoming, offers: OFFERS, ...plansInfo() });
  });

  // The bell: my notifications, my town's alerts and the team's announcements.
  registerNotifications(app, db);

  // Report, react, delete my own messages.
  registerCommunity(app, { db, requireUser: auth.requireUser, requireActive: auth.requireActive, writeLimit });
  // « Vérifier mon identité »: ID photo + selfie, checked by the admin.
  registerIdentity(app, { db, requireUser: auth.requireUser, writeLimit });

  // Undefined API routes must not fall through to the SPA's index.html.
  app.all('/api/*', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found' });
  });

  // JSON errors for the API instead of Express's default HTML page.
  app.use('/api', (err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    // Body too large, malformed JSON…: the client's fault, say so instead of a 500.
    if (typeof err?.status === 'number' && err.status >= 400 && err.status < 500) {
      return res.status(err.status).json({ error: err.status === 413 ? 'Contenu trop long.' : 'Requête invalide.' });
    }
    console.error('API Error:', err);
    res.status(500).json({ error: 'Internal Server Error' });
  });
}

/* ---------- Validation helpers ---------- */

const MAX_UPLOAD = 8 * 1024 * 1024;
const VIEW_WINDOW = 30 * 60_000;

/** YYYY-MM-DD that exists in the calendar (no 30 February). */
function realDate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
}


function cleanText(raw: unknown, max: number): { value: string } | { error: string } {
  const value = typeof raw === 'string' ? raw.trim() : '';
  if (!value) return { error: 'Le message est vide.' };
  if (value.length > max) return { error: `${max} caractères maximum.` };
  return { value };
}

const CERTAINTIES = ['confirmed', 'probable', 'unknown'];

interface EventInput {
  name: string;
  location: string;
  latitude: number | null;
  longitude: number | null;
  date: string;
  time: string | null;
  type: string;
  food_certainty: string;
  description: string | null;
  poster_url: string | null;
  /** Free, but you must sign up first (form, WhatsApp, on site…). */
  registration_required: boolean;
  registration_url: string | null;
  registration_info: string | null;
  registration_deadline: string | null;
}

export function validateEvent(body: unknown, isOurPhoto: (url: string) => boolean = (url) => /^\/uploads\/[\w-]+\.[a-z]+$/.test(url)): { value: EventInput } | { error: string } {
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
  const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
  const name = str(b.name);
  if (name.length < 2 || name.length > 120) return { error: 'Le titre doit faire entre 2 et 120 caractères.' };
  const location = str(b.location);
  if (!location || location.length > 200) return { error: "L'adresse est obligatoire (200 caractères maximum)." };
  const date = str(b.date);
  if (!realDate(date)) return { error: 'Date invalide.' };
  // Yesterday is still accepted (phones a few hours off, a party that ran past midnight); older is a mistake.
  if (date < new Date(Date.now() - 86_400_000).toISOString().slice(0, 10)) return { error: 'Cette date est déjà passée.' };
  const time = str(b.time);
  if (time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return { error: 'Heure invalide.' };
  const latitude = num(b.latitude);
  const longitude = num(b.longitude);
  if ((latitude !== null && Math.abs(latitude) > 90) || (longitude !== null && Math.abs(longitude) > 180)) return { error: 'Position invalide sur la carte.' };
  const type = str(b.type).slice(0, 40) || 'Divers';
  const food = str(b.food_certainty);
  const description = str(b.description);
  if (description.length > 1000) return { error: 'La description doit faire 1000 caractères maximum.' };
  const poster = str(b.poster_url);
  if (poster && !isOurPhoto(poster)) return { error: 'Photo invalide.' };
  const registration = validateRegistration(b, date);
  if ('error' in registration) return registration;
  return {
    value: {
      name,
      location,
      latitude,
      longitude,
      date,
      time: time || null,
      type,
      food_certainty: CERTAINTIES.includes(food) ? food : 'unknown',
      description: description || null,
      poster_url: poster || null,
      ...registration.value,
    },
  };
}

/** Only real web pages (http/https with a host): never javascript: or other schemes. */
function webLink(raw: string): string | null {
  try {
    const u = new URL(raw);
    return (u.protocol === 'https:' || u.protocol === 'http:') && u.hostname.includes('.') ? u.toString() : null;
  } catch {
    return null;
  }
}

type RegistrationInput = Pick<EventInput, 'registration_required' | 'registration_url' | 'registration_info' | 'registration_deadline'>;

function validateRegistration(b: Record<string, unknown>, eventDate: string): { value: RegistrationInput } | { error: string } {
  const none: RegistrationInput = { registration_required: false, registration_url: null, registration_info: null, registration_deadline: null };
  if (b.registration_required !== true) return { value: none };
  const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
  const rawUrl = str(b.registration_url);
  const url = rawUrl ? webLink(rawUrl) : null;
  if (rawUrl && (!url || rawUrl.length > 300)) return { error: "Le lien d'inscription doit être une adresse web complète (https://…)." };
  const info = str(b.registration_info);
  if (info.length > 300) return { error: "Les infos d'inscription doivent faire 300 caractères maximum." };
  if (!url && !info) return { error: "Indique comment s'inscrire : un lien ou une explication." };
  const deadline = str(b.registration_deadline);
  if (deadline && !realDate(deadline)) return { error: "Date limite d'inscription invalide." };
  if (deadline && deadline > eventDate) return { error: "La date limite d'inscription doit être avant l'événement." };
  return { value: { registration_required: true, registration_url: url, registration_info: info || null, registration_deadline: deadline || null } };
}
