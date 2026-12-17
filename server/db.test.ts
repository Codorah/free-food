import { test } from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { isConnectionError, sqliteDb, toPgPlaceholders } from './db.ts';

test('turns ? placeholders into $1, $2… for Postgres', () => {
  assert.equal(toPgPlaceholders('SELECT * FROM t WHERE a = ? AND b > ?'), 'SELECT * FROM t WHERE a = $1 AND b > $2');
  assert.equal(toPgPlaceholders('SELECT 1'), 'SELECT 1');
});

test('leaves question marks inside quoted strings alone', () => {
  assert.equal(toPgPlaceholders("SELECT '?' AS q, x FROM t WHERE y = ?"), "SELECT '?' AS q, x FROM t WHERE y = $1");
});

test('sqlite adapter: insert returns the new id, get/all/run are async', async () => {
  const db = sqliteDb(new Database(':memory:'));
  await db.exec('CREATE TABLE t (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT)');
  assert.equal(await db.insert('INSERT INTO t (name) VALUES (?)', 'a'), 1);
  assert.equal(await db.insert('INSERT INTO t (name) VALUES (?)', 'b'), 2);
  assert.deepEqual(await db.get('SELECT name FROM t WHERE id = ?', 2), { name: 'b' });
  assert.equal(await db.get('SELECT name FROM t WHERE id = ?', 99), undefined);
  assert.equal((await db.all('SELECT * FROM t')).length, 2);
  assert.deepEqual(await db.run('DELETE FROM t WHERE id = ?', 1), { changes: 1 });
});

test('sqlite adapter: a failed transaction changes nothing', async () => {
  const db = sqliteDb(new Database(':memory:'));
  await db.exec('CREATE TABLE t (id INTEGER PRIMARY KEY, name TEXT NOT NULL)');
  await assert.rejects(
    db.tx(async (t) => {
      await t.run('INSERT INTO t (name) VALUES (?)', 'kept?');
      await t.run('INSERT INTO t (name) VALUES (?)', null);
    }),
  );
  assert.equal((await db.all('SELECT * FROM t')).length, 0);
  await db.tx(async (t) => t.run('INSERT INTO t (name) VALUES (?)', 'ok'));
  assert.equal((await db.all('SELECT * FROM t')).length, 1);
});

test('only connection failures are retried, never SQL errors', () => {
  assert.equal(isConnectionError(Object.assign(new Error('read ECONNRESET'), { code: 'ECONNRESET' })), true);
  assert.equal(isConnectionError(new Error('Connection terminated due to connection timeout')), true);
  assert.equal(isConnectionError(Object.assign(new Error('duplicate key value'), { code: '23505' })), false);
  assert.equal(isConnectionError(Object.assign(new Error('syntax error'), { code: '42601' })), false);
  assert.equal(isConnectionError(null), false);
});
