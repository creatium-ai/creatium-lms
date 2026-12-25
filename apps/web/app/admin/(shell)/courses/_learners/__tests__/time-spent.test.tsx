import type { LearnerProgress } from '@open-lms/contracts';
import { cleanup, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { aLearner } from '../../../../../../test/courses';
import { renderInTheme } from '../../../../../../test/render';
import { LearnersList } from '../LearnersList';
import { toRow } from '../model';

const TIME = 'Time spent';
const WATCHED = aLearner();
/** A link says only that it was opened, and later that it was done. */
const OPENED = aLearner({
  enrolmentId: '33333333-3333-4333-8333-333333333302',
  displayName: 'Asha Rao',
  attempt: WATCHED.attempt && { ...WATCHED.attempt, progress: 0, timeSpentSeconds: 0 },
});

const show = (...learners: LearnerProgress[]) =>
  renderInTheme(<LearnersList rows={learners.map(toRow)} busy={false} />);
const headers = () => screen.getAllByRole('columnheader').map((cell) => cell.textContent);
/** The width decides which of the two is drawn, and there is none here. */
const captions = () =>
  screen
    .getAllByRole('listitem', { hidden: true })
    .map((item) => item.querySelector('small')?.textContent);

afterEach(cleanup);

describe('the time spent in the list of learners', () => {
  it('is left out where nothing measured any, as for a link', () => {
    show(OPENED);
    expect(headers()).toEqual(['Learner', 'Progress', 'Last active', 'Enrolled']);
    expect(captions()).toEqual(['Started • Enrolled 2 Nov 2026']);
  });

  it('is there as soon as one person has some', () => {
    show(WATCHED, OPENED);
    expect(headers()).toContain(TIME);
    expect(captions()).toEqual([
      '34% done • Time spent: 10 min • Enrolled 2 Nov 2026',
      'Started • Enrolled 2 Nov 2026',
    ]);
    expect(screen.getByRole('row', { name: /Asha Rao/ }).textContent).toContain('None');
  });
});
