import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import type { AddressInfo } from 'node:net';
import Database from 'better-sqlite3';
import express from 'express';
import { registerApi } from './api.ts';
import { type Db, sqliteDb } from './db.ts';

test('a database failure inside a route gives a JSON 500, not a hanging request', async () => {
  const real = sqliteDb(new Database(':memory:'));
  let broken = false;
  const flaky: Db = { ...real, all: (sql, ...p) => (broken ? Promise.reject(new Error('connexion perdue')) : real.all(sql, ...p)) };
  const app = express();
  await registerApi(app, flaky, os.tmpdir());
  const server = app.listen(0);
  try {
    broken = true;
    const res = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/api/events`, { signal: AbortSignal.timeout(3000) });
    assert.equal(res.status, 500);
    assert.deepEqual(await res.json(), { error: 'Internal Server Error' });
  } finally {
    server.close();
  }
});
