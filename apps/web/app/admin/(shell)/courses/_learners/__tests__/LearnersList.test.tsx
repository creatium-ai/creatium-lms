import { cleanup, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { aLearner } from '../../../../../../test/courses';
import { renderInTheme } from '../../../../../../test/render';
import { LearnersList } from '../LearnersList';
import { toRow } from '../model';

const LATE = '2026-12-24T20:00:00.000Z';
const DUE = '2027-01-12T23:59:59.000Z';
const rows = [
  toRow(aLearner({ completedAt: LATE, enrolledAt: LATE, dueAt: DUE, attempt: null })),
  toRow(aLearner({ enrolmentId: 'other', attempt: null, enrolledAt: LATE })),
];

const show = () => renderInTheme(<LearnersList rows={rows} busy={false} />);
const cells = (place: number) =>
  within(screen.getByRole('table')).getAllByRole('row').at(place)!.querySelectorAll('td, th');
const texts = (place: number) => Array.from(cells(place), ({ textContent }) => textContent);
const captions = () =>
  screen
    .getAllByRole('listitem', { hidden: true })
    .map((item) => item.querySelector('small')?.textContent);

beforeEach(() => vi.stubEnv('TZ', 'Asia/Kolkata'));
afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
});

describe('the days in the list of learners', () => {
  it('are the reader’s own, but a due date is the same for everyone', () => {
    show();
    expect(texts(1).slice(1)).toEqual([
      'Completed 25 Dec 2026',
      'Due 12 Jan 2027',
      'None',
      '25 Dec 2026',
      '25 Dec 2026',
    ]);
    expect(texts(2).slice(1)).toEqual(['Not started', '', 'None', 'None', '25 Dec 2026']);
  });

  it('are the same in the rows of a phone', () => {
    show();
    expect(captions()).toEqual([
      'Completed 25 Dec 2026 • Due 12 Jan 2027 • Time spent: None • Enrolled 25 Dec 2026',
      'Not started • Time spent: None • Enrolled 25 Dec 2026',
    ]);
  });
});
