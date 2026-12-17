import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type Database from 'better-sqlite3';
import express from 'express';
import multer from 'multer';
import { createAuth } from './auth.js';
import { type AdminConfig, createAdminRouter, createOrganizerRouter, migrateDashboards } from './dashboards.js';

/**
 * Every /api route of the app. Reads are open to visitors; anything that writes
 * needs an account, and always uses the signed-in user's id (never one sent by
 * the client).
 */
export function registerApi(
  app: express.Express,
  db: Database.Database,
  uploadDir: string,
  // Admin login comes from the server's environment (ADMIN_EMAIL, ADMIN_PASSWORD_HASH), never from the code.
  admin: AdminConfig = { adminEmail: process.env.ADMIN_EMAIL, adminPasswordHash: process.env.ADMIN_PASSWORD_HASH },
): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      location TEXT NOT NULL,
      latitude REAL,
      longitude REAL,
      date TEXT NOT NULL,
      time TEXT,
      type TEXT,
      food_certainty TEXT DEFAULT 'unknown',
      description TEXT,
      poster_url TEXT,
      reporter_email TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS participants (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      event_id INTEGER,
      user_email TEXT,
      FOREIGN KEY(event_id) REFERENCES events(id)
    );

    CREATE TABLE IF NOT EXISTS comments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      event_id INTEGER,
      user_email TEXT,
      content TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(event_id) REFERENCES events(id)
    );

    CREATE TABLE IF NOT EXISTS reports (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      event_id INTEGER,
      user_email TEXT,
      reason TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(event_id) REFERENCES events(id)
    );

    CREATE TABLE IF NOT EXISTS chat_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_email TEXT NOT NULL,
      content TEXT NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
  `);

  const auth = createAuth(db, {
    // « J'organise des événements » at sign-up: the request waits for the admin's validation.
    onSignup: (userId, input) => {
      if (!input.organization) return;
      db.prepare('INSERT INTO organizer_requests (user_id, org_name, kind) VALUES (?, ?, ?)').run(userId, input.organization.org_name, input.organization.kind);
    },
  });
  migrateDashboards(db);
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
  app.use('/api/organizer', createOrganizerRouter(db, auth.requireUser));
  app.use('/api/admin', createAdminRouter(db, admin));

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
  const eventExists = db.prepare('SELECT 1 FROM events WHERE id = ?');
  const needEvent: express.RequestHandler = (req, res, next) => {
    if (!eventExists.get(req.params.id)) return res.status(404).json({ error: 'Événement introuvable.' });
    next();
  };

  app.post('/api/upload', auth.requireUser, writeLimit, (req, res) => {
    upload(req, res, (err: unknown) => {
      if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') return res.status(413).json({ error: 'Photo trop lourde (8 Mo maximum).' });
      if (err) return res.status(400).json({ error: 'Envoi de la photo impossible.' });
      if (!req.file) return res.status(400).json({ error: 'Aucune photo reçue.' });
      const ext = imageExtension(req.file.buffer);
      if (!ext) return res.status(400).json({ error: 'Seules les photos JPEG, PNG ou WebP sont acceptées.' });
      const name = `${Date.now()}-${randomBytes(6).toString('hex')}.${ext}`;
      fs.writeFileSync(path.join(uploadDir, name), req.file.buffer);
      res.json({ url: `/uploads/${name}` });
    });
  });

  app.get('/api/events', (req, res) => {
    const user = req.userId ?? (typeof req.query.user === 'string' ? req.query.user : '');
    const events = db
      .prepare(
        `SELECT e.*,
        (SELECT COUNT(*) FROM participants WHERE event_id = e.id) as participant_count,
        (SELECT COUNT(*) FROM comments WHERE event_id = e.id) as comment_count,
        EXISTS(SELECT 1 FROM participants WHERE event_id = e.id AND user_email = ?) as is_going,
        (COALESCE(e.featured_until, 0) > ?) as featured,
        (SELECT role = 'organizer' FROM users WHERE id = e.reporter_email) as host_organizer
        FROM events e
        ORDER BY date ASC, time ASC`,
      )
      .all(user, Date.now());
    res.json(events);
  });

  app.get('/api/events/:id', (req, res) => {
    const event = db
      .prepare(
        `SELECT e.*, (COALESCE(e.featured_until, 0) > ?) as featured, u.pseudo AS host_name, (u.role = 'organizer') AS host_organizer
        FROM events e LEFT JOIN users u ON u.id = e.reporter_email WHERE e.id = ?`,
      )
      .get(Date.now(), req.params.id);
    if (!event) return res.status(404).json({ error: 'Event not found' });
    db.prepare('UPDATE events SET view_count = view_count + 1 WHERE id = ?').run(req.params.id);
    const participants = db
      .prepare('SELECT p.user_email, u.pseudo AS user_name FROM participants p LEFT JOIN users u ON u.id = p.user_email WHERE p.event_id = ?')
      .all(req.params.id);
    const comments = db
      .prepare('SELECT c.*, u.pseudo AS user_name FROM comments c LEFT JOIN users u ON u.id = c.user_email WHERE c.event_id = ? ORDER BY c.created_at DESC, c.id DESC')
      .all(req.params.id);
    res.json({ ...event, participants, comments });
  });

  app.post('/api/events', auth.requireUser, writeLimit, (req, res) => {
    const check = validateEvent(req.body);
    if ('error' in check) return res.status(400).json({ error: check.error });
    const { name, location, latitude, longitude, date, time, type, food_certainty, description, poster_url } = check.value;
    try {
      const info = db
        .prepare(
          `INSERT INTO events (name, location, latitude, longitude, date, time, type, food_certainty, description, poster_url, reporter_email)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(name, location, latitude, longitude, date, time, type || 'Divers', food_certainty || 'unknown', description ?? null, poster_url ?? null, req.userId);
      res.json({ id: info.lastInsertRowid });
    } catch (err: any) {
      console.error('Save Event Error:', err);
      res.status(500).json({ error: "L'événement n'a pas pu être enregistré." });
    }
  });

  app.post('/api/events/:id/join', auth.requireUser, needEvent, (req, res) => {
    const existing = db.prepare('SELECT id FROM participants WHERE event_id = ? AND user_email = ?').get(req.params.id, req.userId);
    if (existing) return res.json({ success: true, message: 'Already joined' });
    db.prepare('INSERT INTO participants (event_id, user_email) VALUES (?, ?)').run(req.params.id, req.userId);
    res.json({ success: true });
  });

  app.delete('/api/events/:id/join', auth.requireUser, (req, res) => {
    db.prepare('DELETE FROM participants WHERE event_id = ? AND user_email = ?').run(req.params.id, req.userId);
    res.json({ success: true });
  });

  app.post('/api/events/:id/comments', auth.requireUser, writeLimit, needEvent, (req, res) => {
    const content = cleanText(req.body?.content, 500);
    if ('error' in content) return res.status(400).json({ error: content.error });
    db.prepare('INSERT INTO comments (event_id, user_email, content) VALUES (?, ?, ?)').run(req.params.id, req.userId, content.value);
    res.json({ success: true });
  });

  app.post('/api/events/:id/report', auth.requireUser, writeLimit, needEvent, (req, res) => {
    const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim().slice(0, 300) : null;
    db.prepare('INSERT INTO reports (event_id, user_email, reason) VALUES (?, ?, ?)').run(req.params.id, req.userId, reason || null);
    res.json({ success: true });
  });

  app.get('/api/chat', (_req, res) => {
    const messages = db
      .prepare(
        'SELECT * FROM (SELECT m.*, u.pseudo AS user_name FROM chat_messages m LEFT JOIN users u ON u.id = m.user_email ORDER BY m.id DESC LIMIT 100) ORDER BY id ASC',
      )
      .all();
    res.json(messages);
  });

  app.post('/api/chat', auth.requireUser, writeLimit, (req, res) => {
    const content = cleanText(req.body?.content, 500);
    if ('error' in content) return res.status(400).json({ error: content.error });
    db.prepare('INSERT INTO chat_messages (user_email, content) VALUES (?, ?)').run(req.userId, content.value);
    res.json({ success: true });
  });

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

/** The real type of an uploaded image, from its first bytes (never from its name or declared type). */
export function imageExtension(buf: Buffer): 'jpg' | 'png' | 'webp' | null {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buf.length >= 12 && buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP') return 'webp';
  return null;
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
}

export function validateEvent(body: unknown): { value: EventInput } | { error: string } {
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
  const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
  const name = str(b.name);
  if (name.length < 2 || name.length > 120) return { error: 'Le titre doit faire entre 2 et 120 caractères.' };
  const location = str(b.location);
  if (!location || location.length > 200) return { error: "L'adresse est obligatoire (200 caractères maximum)." };
  const date = str(b.date);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return { error: 'Date invalide.' };
  const time = str(b.time);
  if (time && !/^\d{2}:\d{2}$/.test(time)) return { error: 'Heure invalide.' };
  const type = str(b.type).slice(0, 40) || 'Divers';
  const food = str(b.food_certainty);
  const description = str(b.description);
  if (description.length > 1000) return { error: 'La description doit faire 1000 caractères maximum.' };
  const poster = str(b.poster_url);
  if (poster && !/^\/uploads\/[\w.-]+$/.test(poster)) return { error: 'Photo invalide.' };
  return {
    value: {
      name,
      location,
      latitude: num(b.latitude),
      longitude: num(b.longitude),
      date,
      time: time || null,
      type,
      food_certainty: CERTAINTIES.includes(food) ? food : 'unknown',
      description: description || null,
      poster_url: poster || null,
    },
  };
}
