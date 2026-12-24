import type { PathReport } from '@open-lms/contracts';
import { cleanup, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { PATH_ID } from '../../../../../../../test/learning-paths';
import { renderInTheme } from '../../../../../../../test/render';
import { PathProgress, percentOf } from '../PathProgress';

afterEach(cleanup);

const reportOf = (learners: number, completed: number, overdue = 0): PathReport => ({
  id: PATH_ID,
  title: 'Selling with confidence',
  learners,
  completed,
  overdue,
});

it('says the share who finished, how many have the path and how many are late', () => {
  renderInTheme(<PathProgress report={reportOf(26, 5, 3)} />);
  const card = screen.getByRole('group', { name: 'How it is going' });
  expect(card.textContent).toContain('19% completed');
  expect(card.textContent).toContain('26 people, 3 overdue');
});

it('leads to the learners', () => {
  renderInTheme(<PathProgress report={reportOf(1, 0)} />);
  expect(screen.getByRole('link', { name: 'See learners' }).getAttribute('href')).toBe('#learners');
  expect(screen.getByText('1 person, 0 overdue')).toBeTruthy();
});

it('says all finished only when all did', () => {
  expect([
    percentOf(reportOf(0, 0)),
    percentOf(reportOf(400, 399)),
    percentOf(reportOf(4, 4)),
  ]).toEqual([0, 99, 100]);
});

it('says a whole share as it is', () => {
  const whole = Array.from({ length: 101 }, (_, completed) => completed);
  expect(whole.map((completed) => percentOf(reportOf(100, completed)))).toEqual(whole);
});
