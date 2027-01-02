import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { aLearner, LEARNER_ID } from '../../../../../../test/courses';
import { renderInTheme } from '../../../../../../test/render';
import { forgetOldPage, markOld } from '../../../../../_update/old-page';
import { UNSURE_MESSAGE } from '../../../../_ui/state-copy';
import { markLearnerAction, unmarkLearnerAction } from '../../_actions/actions';
import { LearnersSection } from '../../_learners/LearnersSection';
import { toRow } from '../../_learners/model';

const refresh = vi.fn();
const router = { push: vi.fn(), replace: vi.fn(), refresh };
vi.mock('next/navigation', () => ({
  useRouter: () => router,
  usePathname: () => '/admin/courses/c1',
}));
vi.mock('../../_actions/actions', () => ({
  markLearnerAction: vi.fn(),
  unmarkLearnerAction: vi.fn(),
}));

const AT = '2026-12-01T10:00:00.000Z';
const MARKED = {
  completedAt: AT,
  completionMark: { byName: 'Robin Vale', reason: 'Attended the class', day: '2026-12-01' },
};

const listOf = (learner = aLearner()) => (
  <LearnersSection
    course={{ id: 'c1', title: 'Price talk' }}
    view={{ kind: 'learners', status: 'all', rows: [toRow(learner)], after: null, next: null }}
    base="/admin/courses/c1?tab=people"
    abilities={{ enrol: true, remove: true } as never}
  />
);
const show = (learner = aLearner()) => renderInTheme(listOf(learner));
const press = (name: string) =>
  act(async () => {
    fireEvent.click(screen.getByRole('button', { name }));
    await Promise.resolve();
  });

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.unstubAllEnvs();
  forgetOldPage();
});

describe('a mark, from the list of learners', () => {
  it('is made in a dialog of its own, and said on the page', async () => {
    vi.mocked(markLearnerAction).mockResolvedValue({ kind: 'done', completedAt: AT });
    show();
    await press('Grace Mbeki');
    await press('Mark as complete');
    fireEvent.change(screen.getByLabelText('Reason'), { target: { value: 'On site' } });
    await press('Mark as complete');
    expect(markLearnerAction).toHaveBeenCalledWith(
      'c1',
      LEARNER_ID,
      expect.objectContaining({ reason: 'On site', was: null }),
    );
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByText('Grace Mbeki is marked as complete.')).toBeTruthy();
    expect(refresh).toHaveBeenCalled();
  });

  it('reads the list again on Cancel, once a save had no answer', async () => {
    vi.mocked(markLearnerAction).mockRejectedValue(new Error('offline'));
    const { rerender } = show();
    await press('Grace Mbeki');
    await press('Mark as complete');
    fireEvent.change(screen.getByLabelText('Reason'), { target: { value: 'On site' } });
    await press('Mark as complete');
    expect(screen.getByRole('dialog').textContent).toContain(UNSURE_MESSAGE);
    expect(screen.getByLabelText('Reason')).toHaveProperty('value', 'On site');
    expect(refresh).not.toHaveBeenCalled();
    await press('Cancel');
    expect(refresh).toHaveBeenCalledTimes(1);
    rerender(listOf(aLearner(MARKED)));
    await press('Grace Mbeki');
    expect(screen.getByRole('button', { name: 'Undo completion' })).toBeTruthy();
  });

  it('reads nothing again on Cancel when nothing was sent', async () => {
    show();
    await press('Grace Mbeki');
    await press('Mark as complete');
    await press('Cancel');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(refresh).not.toHaveBeenCalled();
  });

  it.each([
    ['Mark as complete', false, 'Grace Mbeki is marked as complete.'],
    ['Undo completion', true, 'The completion of Grace Mbeki is undone.'],
  ] as const)('does not refresh an old page after %s', async (name, alreadyMarked, message) => {
    vi.mocked(markLearnerAction).mockResolvedValue({ kind: 'done', completedAt: AT });
    vi.mocked(unmarkLearnerAction).mockResolvedValue({ kind: 'done', completedAt: null });
    show(alreadyMarked ? aLearner(MARKED) : aLearner());
    await press('Grace Mbeki');
    await press(name);
    if (!alreadyMarked) {
      fireEvent.change(screen.getByLabelText('Reason'), { target: { value: 'On site' } });
    }
    markOld();
    await press(name);

    expect(screen.getByText(message)).toBeTruthy();
    expect(refresh).not.toHaveBeenCalled();
  });

  it('shows the local day of the learner’s own completion after undo', async () => {
    vi.stubEnv('TZ', 'Asia/Kolkata');
    vi.mocked(unmarkLearnerAction).mockResolvedValue({
      kind: 'done',
      completedAt: '2026-11-20T20:00:00.000Z',
    });
    show(aLearner(MARKED));
    await press('Grace Mbeki');
    await press('Undo completion');
    await press('Undo completion');
    expect(screen.getByText(/finished the course on 21 Nov 2026\./)).toBeTruthy();
  });

  it.each([
    [{ kind: 'done', completedAt: null } as const, 'The completion of Grace Mbeki is undone.'],
    [
      { kind: 'done', completedAt: '2026-11-20T10:00:00.000Z' } as const,
      'The completion by hand is undone. Grace Mbeki finished the course on 20 Nov 2026.',
    ],
    [
      { kind: 'conflict' } as const,
      'Grace Mbeki has no completion by hand any more. Reload the page.',
    ],
    [
      { kind: 'moved' } as const,
      'The completion of Grace Mbeki was changed after you opened this. Nothing was undone.',
    ],
  ])('is undone once that is confirmed', async (answer, words) => {
    vi.mocked(unmarkLearnerAction).mockResolvedValue(answer);
    show(aLearner(MARKED));
    await press('Grace Mbeki');
    await press('Undo completion');
    const question = screen.getByRole('alertdialog');
    expect(question.textContent).toContain(
      'Their progress goes back to what they did in the lessons. If completing it gave them another course, that one goes too, unless they finished it or something else gives it. If this course is assigned to them no more, it goes as well. What they did is kept.',
    );
    expect(unmarkLearnerAction).not.toHaveBeenCalled();
    await press('Undo completion');
    const { day, reason } = MARKED.completionMark;
    expect(unmarkLearnerAction).toHaveBeenCalledWith('c1', LEARNER_ID, { day, reason });
    expect(screen.getByText(words, { exact: false })).toBeTruthy();
    expect(refresh).toHaveBeenCalled();
  });
});
