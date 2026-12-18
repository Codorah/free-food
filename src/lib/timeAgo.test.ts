import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sqlDate, timeAgo } from './timeAgo.ts';

const now = new Date('2026-12-18T12:00:00Z');

test('timeAgo: a message just sent says « à l’instant », even if the phone clock is a bit ahead or behind', () => {
  assert.equal(timeAgo('2026-12-18 12:00:00', now), 'à l’instant');
  assert.equal(timeAgo('2026-12-18 11:59:20', now), 'à l’instant');
  assert.equal(timeAgo('2026-12-18 12:00:40', now), 'à l’instant'); // server slightly ahead
});

test('timeAgo: older ones say how long ago', () => {
  assert.equal(timeAgo('2026-12-18 11:55:00', now), 'il y a 5 minutes');
  assert.equal(timeAgo('2026-12-18 09:00:00', now), 'il y a 3 heures');
  assert.equal(timeAgo('2026-12-16 12:00:00', now), 'il y a 2 jours');
});

test('sqlDate: SQLite text and ISO dates are both read as UTC', () => {
  assert.equal(sqlDate('2026-12-18 12:00:00').toISOString(), '2026-12-18T12:00:00.000Z');
  assert.equal(sqlDate('2026-12-18T12:00:00.000Z').toISOString(), '2026-12-18T12:00:00.000Z');
});
