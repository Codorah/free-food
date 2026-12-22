import type { Db } from './db.js';

/**
 * Tables for SQLite (laptop, tests). In production the Postgres tables come from
 * supabase/migrations/*.sql, applied once: the app's database user can't change the schema.
 */
const SQLITE_SCHEMA = `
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
  CREATE TABLE IF NOT EXISTS reactions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    target_type TEXT NOT NULL,
    target_id INTEGER NOT NULL,
    user_id TEXT NOT NULL,
    emoji TEXT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (target_type, target_id, user_id)
  );
  CREATE TABLE IF NOT EXISTS identity_checks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id TEXT NOT NULL,
    doc_type TEXT NOT NULL,
    document BLOB,
    document_mime TEXT,
    selfie BLOB,
    selfie_mime TEXT,
    status TEXT NOT NULL DEFAULT 'pending',
    reason TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    decided_at INTEGER
  );
  CREATE TABLE IF NOT EXISTS notifications (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id TEXT,
    city TEXT,
    event_id INTEGER,
    title TEXT NOT NULL,
    body TEXT,
    created_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS purchases (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id TEXT NOT NULL,
    item TEXT NOT NULL,
    amount INTEGER NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    decided_at DATETIME
  );
  CREATE TABLE IF NOT EXISTS admin_sessions (
    token_hash TEXT PRIMARY KEY,
    expires_at INTEGER NOT NULL
  );
`;

/** Columns added after the first release, for SQLite files made by older versions. */
const LATER_COLUMNS: [table: string, column: string, definition: string][] = [
  ['users', 'account_type', "TEXT NOT NULL DEFAULT 'user'"],
  ['users', 'role', "TEXT NOT NULL DEFAULT 'user'"],
  ['events', 'featured_until', 'INTEGER'],
  ['events', 'view_count', 'INTEGER NOT NULL DEFAULT 0'],
  ['users', 'first_name', 'TEXT'],
  ['users', 'last_name', 'TEXT'],
  ['users', 'rules_accepted_at', 'INTEGER'],
  ['users', 'suspended_until', 'INTEGER'],
  ['reports', 'target_type', "TEXT NOT NULL DEFAULT 'event'"],
  ['reports', 'target_id', 'INTEGER'],
  ['comments', 'hidden', 'INTEGER NOT NULL DEFAULT 0'],
  ['chat_messages', 'hidden', 'INTEGER NOT NULL DEFAULT 0'],
  ['events', 'registration_required', 'INTEGER NOT NULL DEFAULT 0'],
  ['events', 'registration_url', 'TEXT'],
  ['events', 'registration_info', 'TEXT'],
  ['events', 'registration_deadline', 'TEXT'],
  ['boosts', 'city', 'TEXT'],
  ['boosts', 'posters', 'INTEGER NOT NULL DEFAULT 0'],
  ['users', 'pro_until', 'INTEGER'],
  ['users', 'poster_credits', 'INTEGER NOT NULL DEFAULT 1'],
  ['users', 'alert_credits', 'INTEGER NOT NULL DEFAULT 0'],
  ['events', 'studio_poster', 'INTEGER NOT NULL DEFAULT 0'],
];

export async function ensureSchema(db: Db): Promise<void> {
  if (db.dialect === 'pg') {
    // Fail fast with a clear message if the migration was never applied.
    await db.get('SELECT 1 AS x FROM events LIMIT 1').catch((err) => {
      // 42P01 = table missing: the migration was never applied. Anything else (network…) is passed on as is.
      if (err?.code === '42P01') throw new Error("La base Postgres n'a pas les tables de Mivadounuu : appliquer supabase/migrations.");
      throw err;
    });
    return;
  }
  await db.exec(SQLITE_SCHEMA);
  for (const [table, column, definition] of LATER_COLUMNS) {
    const cols = await db.all<{ name: string }>(`PRAGMA table_info(${table})`);
    if (!cols.some((c) => c.name === column)) await db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
  await db.exec('CREATE INDEX IF NOT EXISTS reports_target_idx ON reports (target_type, target_id)');
  await db.exec('CREATE INDEX IF NOT EXISTS notifications_recent_idx ON notifications (created_at)');
  // « J'y vais » once per person and event, even after a double tap.
  await db.exec('DELETE FROM participants WHERE id NOT IN (SELECT MIN(id) FROM participants GROUP BY event_id, user_email)');
  await db.exec('CREATE UNIQUE INDEX IF NOT EXISTS participants_once ON participants (event_id, user_email)');
  // One identity request waiting per person, even after a double send.
  await db.exec("CREATE UNIQUE INDEX IF NOT EXISTS identity_one_pending ON identity_checks (user_id) WHERE status = 'pending'");
}
