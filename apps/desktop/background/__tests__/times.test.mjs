import assert from 'node:assert/strict';
import test from 'node:test';
import { choices } from '../times.mjs';

test('reminder shortcuts roll to the next local day and omit the afternoon once it starts', () => {
  const now = new Date(2026, 11, 31, 13, 30).getTime();
  assert.deepEqual(choices(now), [
    ['In 1 hour', new Date(2026, 11, 31, 14, 30).getTime()],
    ['This afternoon', new Date(2026, 11, 31, 14).getTime()],
    ['Tomorrow morning', new Date(2027, 0, 1, 9).getTime()],
  ]);
  assert.deepEqual(
    choices(now + 1800000).map(([title]) => title),
    ['In 1 hour', 'Tomorrow morning'],
  );
});
