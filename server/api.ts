import path from 'node:path';
import type Database from 'better-sqlite3';
import express from 'express';
import multer from 'multer';
import { createAuth } from './auth.js';

/**
 * Every /api route of the app. Reads are open to visitors; anything that writes
 * needs an account, and always uses the signed-in user's id (never one sent by
 * the client).
 */
export function registerApi(app: express.Express, db: Database.Database, uploadDir: string): void {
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

  const auth = createAuth(db);
  const upload = multer({
    storage: multer.diskStorage({
      destination: (_req, _file, cb) => cb(null, uploadDir),
      filename: (_req, file, cb) => cb(null, `${Date.now()}-${Math.round(Math.random() * 1e9)}${path.extname(file.originalname)}`),
    }),
  });

  app.use(express.json({ limit: '10mb' }));
  app.use('/uploads', express.static(uploadDir));
  app.use(auth.session);
  app.use('/api/auth', auth.router);

  app.post('/api/upload', auth.requireUser, upload.single('image'), (req, res) => {
    if (!req.file) return res.status(400).json({ error: 'No file uploaded' });
    res.json({ url: `/uploads/${req.file.filename}` });
  });

  app.get('/api/events', (req, res) => {
    const user = req.userId ?? (typeof req.query.user === 'string' ? req.query.user : '');
    const events = db
      .prepare(
        `SELECT e.*,
        (SELECT COUNT(*) FROM participants WHERE event_id = e.id) as participant_count,
        (SELECT COUNT(*) FROM comments WHERE event_id = e.id) as comment_count,
        EXISTS(SELECT 1 FROM participants WHERE event_id = e.id AND user_email = ?) as is_going
        FROM events e
        ORDER BY date ASC, time ASC`,
      )
      .all(user);
    res.json(events);
  });

  app.get('/api/events/:id', (req, res) => {
    const event = db.prepare('SELECT * FROM events WHERE id = ?').get(req.params.id);
    if (!event) return res.status(404).json({ error: 'Event not found' });
    const participants = db
      .prepare('SELECT p.user_email, u.pseudo AS user_name FROM participants p LEFT JOIN users u ON u.id = p.user_email WHERE p.event_id = ?')
      .all(req.params.id);
    const comments = db
      .prepare('SELECT c.*, u.pseudo AS user_name FROM comments c LEFT JOIN users u ON u.id = c.user_email WHERE c.event_id = ? ORDER BY c.created_at DESC, c.id DESC')
      .all(req.params.id);
    res.json({ ...event, participants, comments });
  });

  app.post('/api/events', auth.requireUser, (req, res) => {
    const { name, location, latitude, longitude, date, time, type, food_certainty, description, poster_url } = req.body;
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
      res.status(500).json({ error: 'Failed to save event', details: err.message });
    }
  });

  app.post('/api/events/:id/join', auth.requireUser, (req, res) => {
    const existing = db.prepare('SELECT id FROM participants WHERE event_id = ? AND user_email = ?').get(req.params.id, req.userId);
    if (existing) return res.json({ success: true, message: 'Already joined' });
    db.prepare('INSERT INTO participants (event_id, user_email) VALUES (?, ?)').run(req.params.id, req.userId);
    res.json({ success: true });
  });

  app.delete('/api/events/:id/join', auth.requireUser, (req, res) => {
    db.prepare('DELETE FROM participants WHERE event_id = ? AND user_email = ?').run(req.params.id, req.userId);
    res.json({ success: true });
  });

  app.post('/api/events/:id/comments', auth.requireUser, (req, res) => {
    const { content } = req.body;
    if (typeof content !== 'string' || !content.trim()) return res.status(400).json({ error: 'Content is required' });
    db.prepare('INSERT INTO comments (event_id, user_email, content) VALUES (?, ?, ?)').run(req.params.id, req.userId, content);
    res.json({ success: true });
  });

  app.post('/api/events/:id/report', auth.requireUser, (req, res) => {
    db.prepare('INSERT INTO reports (event_id, user_email, reason) VALUES (?, ?, ?)').run(req.params.id, req.userId, req.body?.reason ?? null);
    res.json({ success: true });
  });

  app.get('/api/chat', (_req, res) => {
    const messages = db
      .prepare('SELECT m.*, u.pseudo AS user_name FROM chat_messages m LEFT JOIN users u ON u.id = m.user_email ORDER BY m.created_at ASC, m.id ASC LIMIT 100')
      .all();
    res.json(messages);
  });

  app.post('/api/chat', auth.requireUser, (req, res) => {
    const { content } = req.body;
    if (typeof content !== 'string' || !content.trim()) return res.status(400).json({ error: 'Content is required' });
    db.prepare('INSERT INTO chat_messages (user_email, content) VALUES (?, ?)').run(req.userId, content);
    res.json({ success: true });
  });

  // Undefined API routes must not fall through to the SPA's index.html.
  app.all('/api/*', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found' });
  });

  // JSON errors for the API instead of Express's default HTML page.
  app.use('/api', (err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error('API Error:', err);
    res.status(500).json({ error: 'Internal Server Error' });
  });
}
