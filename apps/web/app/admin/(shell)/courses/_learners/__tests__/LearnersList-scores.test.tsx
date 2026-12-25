import type { LearnerProgress } from '@open-lms/contracts';
import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { aLearner } from '../../../../../../test/courses';
import { renderInTheme } from '../../../../../../test/render';
import { aScore, SCORED_LESSONS } from '../../../../../../test/scores';
import { LearnersList } from '../LearnersList';
import { toRow } from '../model';

const id = (last: number) => `33333333-3333-4333-8333-33333333330${last}`;
const PASSED = aLearner({ scores: [aScore({ scaled: 0.85, verdict: 'passed' })] });
const SEVERAL = aLearner({
  enrolmentId: id(2),
  displayName: 'Asha Rao',
  scores: [...SCORED_LESSONS],
});
const NONE = aLearner({ enrolmentId: id(3), displayName: 'Tomas Novak' });

const show = (...learners: LearnerProgress[]) =>
  renderInTheme(<LearnersList rows={learners.map(toRow)} busy={false} />);
const headers = () => screen.getAllByRole('columnheader').map((cell) => cell.textContent);
const wideRow = (name: RegExp) => within(screen.getByRole('row', { name }));
/** The width decides which of the two is drawn, and there is none here. */
const HIDDEN = { hidden: true } as const;
const narrow = () => within(screen.getByRole('list', HIDDEN));
const captions = () =>
  narrow()
    .getAllByRole('listitem', HIDDEN)
    .map((item) => item.querySelector('small')?.textContent);

afterEach(cleanup);

describe('the scores in the list of learners', () => {
  it('have no column while nobody on the page has one', () => {
    show(NONE);
    expect(headers()).not.toContain('Score');
    expect(captions()).toEqual(['34% done • Time spent: 10 min • Enrolled 2 Nov 2026']);
  });

  it('stand right after the progress', () => {
    const due = aLearner({ dueAt: '2027-01-12T00:00:00.000Z', scores: PASSED.scores });
    show(due);
    expect(headers()).toEqual([
      'Learner',
      'Progress',
      'Score',
      'Due date',
      'Time spent',
      'Last active',
      'Enrolled',
    ]);
    expect(captions()[0]).toMatch(/^34% done • Score: 85%, passed • Due .+ • Time spent/);
  });

  it('are one score, several behind a button, or an empty cell', () => {
    show(PASSED, SEVERAL, NONE);
    expect(wideRow(/Grace Mbeki/).getByText('Passed')).toBeTruthy();
    expect(wideRow(/Tomas Novak/).getAllByRole('cell')[2]?.textContent).toBe('');
    fireEvent.click(wideRow(/Asha Rao/).getByRole('button', { name: /^3 scores/ }));
    const dialog = screen.getByRole('dialog', { name: 'Scores of Asha Rao' });
    expect(within(dialog).getAllByRole('row')).toHaveLength(4);
  });

  it('open from the line of a phone too', () => {
    show(SEVERAL);
    const open = { name: '3 scores. Scores of Asha Rao', ...HIDDEN };
    fireEvent.click(narrow().getByRole('button', open));
    expect(screen.getByRole('dialog', { name: 'Scores of Asha Rao' })).toBeTruthy();
  });
});
