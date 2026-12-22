import { test } from 'node:test';
import assert from 'node:assert/strict';

// The module reads the phone's storage when loaded: a tiny stand-in for Node.
const store = new Map<string, string>();
(globalThis as Record<string, unknown>).localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) };

test('unreadNotifications: only the ones newer than the last seen', async () => {
  const { unreadNotifications } = await import('./notifications.ts');
  const n = (id: number) => ({ id, title: 't', body: null, event_id: null, city: null, created_at: 0, personal: 0 });
  assert.equal(unreadNotifications([n(5), n(4), n(2)], 3), 2);
  assert.equal(unreadNotifications([n(5)], 5), 0);
  assert.equal(unreadNotifications(undefined, 0), 0);
});
