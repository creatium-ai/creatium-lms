import type { LearnerProgress, ReportedScore } from '@open-lms/contracts';
import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { aLearner, COURSE_ID } from '../../../../../../test/courses';
import { renderInTheme } from '../../../../../../test/render';
import { aScore, SCORED_LESSONS } from '../../../../../../test/scores';
import { LearnerDialog } from '../LearnerDialog';
import { toRow } from '../model';
import type { LearnerActions } from '../useLearnerActions';

const DAY = '2026-11-05T09:00:00.000Z';
// Marked for 6 Nov shortly after midnight in India, when it was still 5 Nov in UTC.
const MARKED = {
  completedAt: '2026-11-05T20:00:00.000Z',
  completionMark: { byName: 'Robin Vale', reason: 'Attended the class on site', day: '2026-11-06' },
};
const marks = { mark: vi.fn(), undo: vi.fn() };
const actions = { start: vi.fn(), changeDue: vi.fn(), marks } as unknown as LearnerActions;

function show(learner: LearnerProgress, can: LearnerActions | undefined = actions) {
  const onClose = vi.fn();
  renderInTheme(
    <LearnerDialog courseId={COURSE_ID} row={toRow(learner)} actions={can} onClose={onClose} />,
  );
  return onClose;
}
const dialog = () => screen.getByRole('dialog', { name: 'Grace Mbeki' });
const buttons = () =>
  within(dialog())
    .getAllByRole('button')
    .map((button) => button.textContent)
    .filter(Boolean);
/** Each fact as "name: value". */
const facts = () =>
  within(dialog())
    .getAllByRole('term')
    .map((term) => `${term.textContent}: ${term.nextElementSibling?.textContent}`);
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

const lesson = (index: number, over: Partial<ReportedScore>): ReportedScore =>
  aScore({
    item: {
      id: `77777777-7777-4777-8777-${String(index).padStart(12, '0')}`,
      title: `Quiz ${index}`,
    },
    ...over,
  });

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.unstubAllEnvs();
});

describe('one learner', () => {
  it('has everything the list leaves out', () => {
    show(aLearner({ dueAt: '2027-01-12T23:59:59.000Z' }));
    expect(dialog().textContent).toContain('34% done');
    expect(facts()).toEqual([
      'Due: 12 Jan 2027',
      expect.stringMatching(/^Last active: \d+ \w+ 2026$/),
      'Time spent: 10 min',
      'Enrolled: 2 Nov 2026',
    ]);
  });

  it('says that somebody marked it, for which day, who and why', () => {
    // Where the time kept for the mark is still on the day before.
    vi.stubEnv('TZ', 'Europe/London');
    show(aLearner({ ...MARKED, attempt: null }));
    expect(dialog().textContent).toContain('Completed by hand 6 Nov 2026');
    expect(facts()).toEqual([
      'Marked by: Robin Vale',
      'Reason: Attended the class on site',
      'Last active: None',
      'Enrolled: 2 Nov 2026',
    ]);
  });

  it('says that nobody can be named for a mark, and still why', () => {
    const { reason } = MARKED.completionMark;
    show(aLearner({ ...MARKED, completionMark: { ...MARKED.completionMark, byName: null } }));
    expect(facts().slice(0, 2)).toEqual(['Marked by: Name not given', `Reason: ${reason}`]);
  });

  it('leaves out a time nothing measured and a date nobody set', () => {
    show(aLearner({ attempt: null }));
    expect(facts()).toEqual(['Last active: None', 'Enrolled: 2 Nov 2026']);
  });

  it('says why the list has them as overdue', () => {
    show(aLearner({ dueAt: '2026-12-15T23:59:59.000Z', overdue: true }));
    expect(facts()).toContain('Due: 15 Dec 2026, overdue');
  });

  it('has the one score of a course without lessons among the facts', () => {
    show(aLearner({ scores: [aScore({ scaled: 0.3, verdict: 'failed', final: false })] }));
    expect(facts()[0]).toBe('Score: 30%, failed so far');
  });

  it('has the scores of lessons in the order of the course', () => {
    show(aLearner({ scores: [...SCORED_LESSONS] }));
    expect(screen.getByRole('heading', { name: 'Scores' })).toBeTruthy();
    expect(facts().slice(-3)).toEqual([
      'Safety quiz: 85%, passed',
      'Ladder check: -25%, failed',
      'Final essay: 105% so far',
    ]);
  });

  it('shows a few of many scores, a failed one first, and then all', () => {
    const scores = [1, 2, 3, 4, 5].map((index) => lesson(index, { scaled: 0.9 }));
    show(aLearner({ scores: [...scores, lesson(6, { verdict: 'failed' })] }));
    expect(facts().slice(-3)).toEqual(['Quiz 6: Failed', 'Quiz 1: 90%', 'Quiz 2: 90%']);
    press('Show all 6');
    expect(facts().at(-1)).toBe('Quiz 6: Failed');
    press('Show fewer');
    expect(facts().slice(-3)[0]).toBe('Quiz 6: Failed');
  });
});

describe('what can be changed of a learner', () => {
  it('is their own due date and taking them out, each after the dialog closed', () => {
    const onClose = show(aLearner());
    press('Change due date');
    press('Remove from course');
    expect(actions.changeDue).toHaveBeenCalledOnce();
    expect(actions.start).toHaveBeenCalledOnce();
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('is marking them as complete, or taking that back', () => {
    const onClose = show(aLearner());
    expect(buttons()).not.toContain('Undo completion');
    press('Mark as complete');
    expect(marks.mark).toHaveBeenCalledOnce();
    expect(onClose).toHaveBeenCalledOnce();
    cleanup();
    show(aLearner(MARKED));
    expect(buttons()).not.toContain('Mark as complete');
    press('Undo completion');
    expect(marks.undo).toHaveBeenCalledOnce();
  });

  it('is no mark for someone who completed it themselves', () => {
    show(aLearner({ completedAt: DAY }));
    expect(buttons()).toEqual(['Show lesson history', 'Change due date', 'Remove from course']);
  });

  it('leaves out a due date that a group or team gives', () => {
    show(aLearner({ byHand: false }));
    expect(buttons()).toEqual(['Show lesson history', 'Mark as complete', 'Remove from course']);
  });

  it('is only enrolling again for someone removed, with what they did kept', () => {
    show(aLearner({ removedAt: DAY }));
    expect(dialog().textContent).toContain('Removed');
    expect(facts()[0]).toBe('Progress: 34% done');
    expect(buttons()).toEqual(['Show lesson history', 'Enroll again']);
  });

  it('lets someone who only reads see lesson history, and why it was marked', () => {
    const row = toRow(aLearner(MARKED));
    renderInTheme(<LearnerDialog courseId={COURSE_ID} row={row} onClose={vi.fn()} />);
    expect(buttons()).toEqual(['Show lesson history']);
    expect(facts()).toContain('Reason: Attended the class on site');
  });
});

describe('a learner whose access ends', () => {
  it('says the day, and offers both dates to change', () => {
    show(aLearner({ endsAt: '2999-01-14T23:59:59.000Z' }));
    expect(facts()).toContain('Access ends: 14 Jan 2999');
    expect(buttons()).toContain('Change dates');
  });

  it('says it has ended', () => {
    show(aLearner({ endsAt: '2020-01-14T23:59:59.000Z' }));
    expect(facts()).toContain('Access ended: 14 Jan 2020');
  });

  it('has the dates first, then the mark, also once it has ended, and the removal last', () => {
    const ended = { endsAt: '2020-01-14T23:59:59.000Z' };
    show(aLearner(ended));
    expect(buttons()).toEqual([
      'Show lesson history',
      'Change dates',
      'Mark as complete',
      'Remove from course',
    ]);
    cleanup();
    show(aLearner({ ...MARKED, ...ended }));
    expect(buttons()).toEqual([
      'Show lesson history',
      'Change dates',
      'Undo completion',
      'Remove from course',
    ]);
  });

  it('offers only the end where the due date comes from a rule', () => {
    show(aLearner({ byHand: false, endsAt: null }));
    expect(buttons()).toContain('Change when access ends');
    expect(buttons()).not.toContain('Change dates');
  });
});
