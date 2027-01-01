import { expect, it } from 'vitest';
import { managerOfATeam, personWith } from '../../../../../../test/me';
import { mayCorrect } from '../may-correct';

it.each([
  ['an admin', personWith('admin'), true],
  ['a manager', personWith('manager'), true],
  ['a manager of one team', managerOfATeam(), true],
  ['an auditor', personWith('auditor'), false],
  ['an auditor who also manages', personWith('auditor', 'manager'), true],
  ['an author', personWith('author'), false],
])('lets %s correct scores: %s', (_who, me, may) => {
  expect(mayCorrect(me)).toBe(may);
});
