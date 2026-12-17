import { test } from 'node:test';
import assert from 'node:assert/strict';
import { unreadCount } from './chat.ts';

const msg = (id: number, user_email: string) => ({ id, user_email, user_name: null, content: 'salut', created_at: '2026-12-17 10:00:00' });

test('counts messages from others newer than the last one seen', () => {
  const list = [msg(1, 'a'), msg(2, 'b'), msg(3, 'a'), msg(4, 'me')];
  assert.equal(unreadCount(list, 1, 'me'), 2);
});

test('never counts my own messages', () => {
  assert.equal(unreadCount([msg(5, 'me'), msg(6, 'me')], 0, 'me'), 0);
});

test('nothing unread when everything was seen or the list is empty', () => {
  assert.equal(unreadCount([msg(1, 'a'), msg(2, 'b')], 2, 'me'), 0);
  assert.equal(unreadCount([], 0, 'me'), 0);
  assert.equal(unreadCount(undefined, 0, 'me'), 0);
});
