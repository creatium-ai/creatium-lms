import { afterEach, expect, it } from 'vitest';
import { movedLayout } from '../layout.js';
import { MOVED_TABLES } from '../tables.js';

const [first] = MOVED_TABLES;
const { moves } = first;
afterEach(() => {
  first.moves = moves;
});

it('is the same each time, and another one when a column is added or gone', () => {
  const now = movedLayout();
  expect(now).toMatch(/^[0-9a-f]{16}$/);
  expect(movedLayout()).toBe(now);
  first.moves = moves.slice(1);
  expect(movedLayout()).not.toBe(now);
  first.moves = [...moves, 'new_column'];
  expect(movedLayout()).not.toBe(now);
});
