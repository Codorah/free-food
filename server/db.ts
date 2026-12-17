import type BetterSqlite3 from 'better-sqlite3';
import pg from 'pg';

/**
 * The one way the server talks to its database. SQL is written once with `?`
 * placeholders and portable syntax; SQLite runs it on a laptop and in tests,
 * Postgres (Supabase) in production.
 */
export interface Db {
  readonly dialect: 'sqlite' | 'pg';
  get<T = Record<string, unknown>>(sql: string, ...params: unknown[]): Promise<T | undefined>;
  all<T = Record<string, unknown>>(sql: string, ...params: unknown[]): Promise<T[]>;
  run(sql: string, ...params: unknown[]): Promise<{ changes: number }>;
  /** Runs an INSERT (written without RETURNING) and gives back the new row's id. */
  insert(sql: string, ...params: unknown[]): Promise<number>;
  /** Everything inside `fn` happens, or nothing does. */
  tx<T>(fn: (db: Db) => Promise<T>): Promise<T>;
  exec(sql: string): Promise<void>;
}

/* ---------- SQLite (local development, tests) ---------- */

export function sqliteDb(raw: BetterSqlite3.Database): Db {
  const db: Db = {
    dialect: 'sqlite',
    get: async (sql, ...p) => raw.prepare(sql).get(...p) as never,
    all: async (sql, ...p) => raw.prepare(sql).all(...p) as never,
    run: async (sql, ...p) => ({ changes: raw.prepare(sql).run(...p).changes }),
    insert: async (sql, ...p) => Number(raw.prepare(sql).run(...p).lastInsertRowid),
    exec: async (sql) => void raw.exec(sql),
    // Single process and synchronous driver: BEGIN … COMMIT around the awaited work is enough here.
    tx: async (fn) => {
      raw.exec('BEGIN');
      try {
        const out = await fn(db);
        raw.exec('COMMIT');
        return out;
      } catch (err) {
        raw.exec('ROLLBACK');
        throw err;
      }
    },
  };
  return db;
}

/* ---------- Postgres (Supabase, production) ---------- */

/** `?` → `$1, $2…`, skipping question marks inside '…' strings. */
export function toPgPlaceholders(sql: string): string {
  let n = 0;
  let quoted = false;
  let out = '';
  for (const ch of sql) {
    if (ch === "'") quoted = !quoted;
    out += ch === '?' && !quoted ? `$${++n}` : ch;
  }
  return out;
}

// Counts and big numbers come back as JS numbers (the app never goes past 2^53),
// and dates in the same UTC "YYYY-MM-DD HH:MM:SS" text as SQLite, so the app sees one format.
const sqliteTime = (s: string) => new Date(s).toISOString().replace('T', ' ').slice(0, 19);
pg.types.setTypeParser(20, (v) => Number(v)); // int8
pg.types.setTypeParser(1700, (v) => Number(v)); // numeric (SUM)
pg.types.setTypeParser(1184, sqliteTime); // timestamptz
pg.types.setTypeParser(1114, (v) => sqliteTime(`${v}Z`)); // timestamp

type Queryable = Pick<pg.Pool, 'query'>;

/** The connection itself failed (asleep serverless instance, network blip): the query never ran. */
export function isConnectionError(err: unknown): boolean {
  const e = err as { code?: string; message?: string } | null;
  return Boolean(e && (['ECONNRESET', 'ECONNREFUSED', 'ETIMEDOUT', 'EPIPE', '57P01'].includes(e.code ?? '') || /Connection terminated|timeout exceeded when trying to connect|connection timeout/i.test(e.message ?? '')));
}

function pgOver(q: Queryable, pool: pg.Pool | null): Db {
  const query = async (sql: string, params: unknown[]) => {
    const text = toPgPlaceholders(sql);
    try {
      return await q.query(text, params);
    } catch (err) {
      // Outside a transaction only, and only once: a fresh connection from the pool.
      if (!pool || !isConnectionError(err)) throw err;
      return q.query(text, params);
    }
  };
  return {
    dialect: 'pg',
    get: async (sql, ...p) => (await query(sql, p)).rows[0],
    all: async (sql, ...p) => (await query(sql, p)).rows,
    run: async (sql, ...p) => ({ changes: (await query(sql, p)).rowCount ?? 0 }),
    insert: async (sql, ...p) => Number((await query(`${sql} RETURNING id`, p)).rows[0].id),
    exec: async (sql) => void (await q.query(sql)),
    tx: async (fn) => {
      if (!pool) return fn(pgOver(q, null)); // already inside a transaction
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const out = await fn(pgOver(client, null));
        await client.query('COMMIT');
        return out;
      } catch (err) {
        await client.query('ROLLBACK').catch(() => {});
        throw err;
      } finally {
        client.release();
      }
    },
  };
}

export function pgDb(connectionString: string, opts: { searchPath?: string } = {}): Db & { close(): Promise<void> } {
  const pool = new pg.Pool({
    connectionString,
    // Supabase only accepts encrypted connections.
    ssl: { rejectUnauthorized: false },
    // A serverless instance handles few requests at once; the Supabase pooler does the rest.
    max: process.env.VERCEL ? 3 : 5,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 8_000,
    ...(opts.searchPath ? { options: `-c search_path=${opts.searchPath}` } : {}),
  });
  pool.on('error', (err) => console.error('Postgres pool error:', err.message));
  return Object.assign(pgOver(pool, pool), { close: () => pool.end() });
}
