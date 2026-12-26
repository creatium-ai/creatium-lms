import { expect, it } from 'vitest';
import { soonestDueAt } from '../soonest-due.js';

const EARLY = '2027-01-12T23:59:59.999Z';
const LATE = '2027-03-01T23:59:59.999Z';

it.each([
  [{ dueAt: null }, null],
  [{ dueAt: null, pathDueAt: null }, null],
  [{ dueAt: LATE }, LATE],
  [{ dueAt: null, pathDueAt: LATE }, LATE],
  [{ dueAt: EARLY, pathDueAt: LATE }, EARLY],
  [{ dueAt: LATE, pathDueAt: EARLY }, EARLY],
])('of %j is %s', (days, soonest) => {
  expect(soonestDueAt(days)).toBe(soonest);
});
