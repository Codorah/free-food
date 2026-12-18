import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toggleReaction } from './community.ts';

test('add, change and take back my reaction, in the fixed order', () => {
  const none = toggleReaction([], '👍');
  assert.deepEqual(none, [{ emoji: '👍', count: 1, mine: true }]);
  const others = [{ emoji: '👍', count: 2, mine: false }];
  assert.deepEqual(toggleReaction(others, '❤️'), [
    { emoji: '👍', count: 2, mine: false },
    { emoji: '❤️', count: 1, mine: true },
  ]);
  // Switching from 👍 (mine) to 😂: 👍 loses one, 😂 gains one.
  assert.deepEqual(toggleReaction([{ emoji: '👍', count: 3, mine: true }], '😂'), [
    { emoji: '👍', count: 2, mine: false },
    { emoji: '😂', count: 1, mine: true },
  ]);
  // Same emoji again: taken back, and an empty chip disappears.
  assert.deepEqual(toggleReaction([{ emoji: '🙏', count: 1, mine: true }], '🙏'), []);
});
