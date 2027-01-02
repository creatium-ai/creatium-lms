import type { LearnerProgress } from '@open-lms/contracts';
import { act, cleanup, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState, type JSX } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { aLearner } from '../../../../../../test/courses';
import { renderInTheme } from '../../../../../../test/render';
import {
  changeOwnDueAction,
  markLearnerAction,
  removeLearnerAction,
  unmarkLearnerAction,
} from '../../_actions/actions';
import { LearnersSection } from '../LearnersSection';
import { toRow } from '../model';

const router = { push: vi.fn(), replace: vi.fn(), refresh: vi.fn() };
vi.mock('next/navigation', () => ({
  useRouter: () => router,
  usePathname: () => '/admin/courses/c1',
}));
vi.mock('../../_actions/actions', () => ({
  changeOwnDueAction: vi.fn(),
  markLearnerAction: vi.fn(),
  removeLearnerAction: vi.fn(),
  unmarkLearnerAction: vi.fn(),
}));

const PAST = '2020-03-01T23:59:59.000Z';
const grace = aLearner({ dueAt: PAST, ownDueAt: PAST });
const marked = aLearner({
  completedAt: PAST,
  completionMark: { byName: 'Robin Vale', reason: 'Attended the class', day: '2020-03-01' },
});
let first = grace;
let show: (learners: LearnerProgress[]) => void;

function Page(): JSX.Element {
  const [learners, setLearners] = useState([first]);
  show = setLearners;
  return (
    <LearnersSection
      course={{ id: 'c1', title: 'Price talk' }}
      view={{
        kind: 'learners',
        status: 'late',
        rows: learners.map(toRow),
        after: null,
        next: null,
      }}
      base="/admin/courses/c1?tab=people"
      abilities={{ enrol: false, remove: true } as never}
    />
  );
}

const press = (name: string) => userEvent.click(screen.getByRole('button', { name }));
const row = () => screen.getByRole('button', { name: 'Grace Mbeki' });
const list = () => screen.getByRole('group', { name: 'Learners of this course' });
/** The page is read again after a change, and has these learners then. */
const leaves = (learners: LearnerProgress[]) =>
  router.refresh.mockImplementationOnce(() => show(learners));

async function remove(): Promise<void> {
  renderInTheme(<Page />);
  await press('Grace Mbeki');
  await press('Remove from course');
  await press('Remove');
}

async function changeDue(): Promise<void> {
  renderInTheme(<Page />);
  await press('Grace Mbeki');
  await press('Change due date');
  await userEvent.click(screen.getByRole('checkbox', { name: 'Set a due date' }));
  await press('Save');
}

async function mark(): Promise<void> {
  renderInTheme(<Page />);
  await press('Grace Mbeki');
  await press('Mark as complete');
  await userEvent.type(screen.getByLabelText(/^Reason/), 'Attended the class');
  await press('Mark as complete');
}

async function takeBack(): Promise<void> {
  first = marked;
  renderInTheme(<Page />);
  await press('Grace Mbeki');
  await press('Undo completion');
  await press('Undo completion');
}

beforeEach(() => {
  vi.resetAllMocks();
  first = grace;
});
afterEach(cleanup);

it('keeps details closed when a learner leaves the list and returns', async () => {
  renderInTheme(<Page />);
  await press('Grace Mbeki');
  expect(screen.getByRole('dialog', { name: 'Grace Mbeki' })).toBeTruthy();
  act(() => show([]));
  expect(screen.queryByRole('dialog')).toBeNull();
  act(() => show([{ ...grace }]));
  expect(screen.queryByRole('dialog')).toBeNull();
});

describe('the words about a removed learner', () => {
  const REMOVED = 'Grace Mbeki was removed. What they did is kept.';

  it.each([
    ['the list still shows them as removed', () => [aLearner({ removedAt: PAST })]],
    ['the list leaves them out', () => []],
  ])('go once they are enrolled again, where %s', async (_case, without) => {
    vi.mocked(removeLearnerAction).mockResolvedValue({ kind: 'done' });
    leaves(without());
    await remove();
    expect(await screen.findByText(REMOVED)).toBeTruthy();
    act(() => show([grace]));
    expect(screen.queryByText(REMOVED)).toBeNull();
  });

  it('stay until the page is read again, and when others are enrolled', async () => {
    vi.mocked(removeLearnerAction).mockResolvedValue({ kind: 'done' });
    await remove();
    expect(await screen.findByText(REMOVED)).toBeTruthy();
    act(() => show([aLearner({ userId: crypto.randomUUID(), enrolmentId: crypto.randomUUID() })]));
    expect(screen.getByText(REMOVED)).toBeTruthy();
  });
});

describe('the focus, once a change is saved', () => {
  it('moves to the list when the learner was removed from it', async () => {
    vi.mocked(removeLearnerAction).mockResolvedValue({ kind: 'done' });
    leaves([]);
    await remove();
    expect(await screen.findByText('Nobody is overdue')).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(list()));
  });

  it('moves to the list when a new due date takes the learner out of it', async () => {
    vi.mocked(changeOwnDueAction).mockResolvedValue({ kind: 'done' });
    leaves([]);
    await changeDue();
    expect(await screen.findByText('Nobody is overdue')).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(list()));
  });

  it('moves to the list when a mark by hand takes the learner out of it', async () => {
    vi.mocked(markLearnerAction).mockResolvedValue({ kind: 'done', completedAt: PAST });
    leaves([]);
    await mark();
    expect(await screen.findByText('Nobody is overdue')).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(list()));
  });

  it('moves to the list when a mark that is taken back does', async () => {
    vi.mocked(unmarkLearnerAction).mockResolvedValue({ kind: 'done', completedAt: null });
    leaves([]);
    await takeBack();
    expect(await screen.findByText('Nobody is overdue')).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(list()));
  });

  it('stays in a dialog that was opened before the list was read again', async () => {
    vi.mocked(removeLearnerAction).mockResolvedValue({ kind: 'done' });
    await remove();
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    await press('CSV columns');
    const cancel = screen.getByRole('button', { name: 'Cancel' });
    act(() => cancel.focus());
    act(() => show([{ ...grace, userId: 'u2' }]));
    expect(document.activeElement).toBe(cancel);
  });

  it('stays on the learner who is still in the list', async () => {
    vi.mocked(removeLearnerAction).mockResolvedValue({ kind: 'kept' });
    leaves([{ ...grace }]);
    await remove();
    expect((await screen.findByRole('alert')).textContent).toContain('still enrolled');
    await waitFor(() => expect(document.activeElement).toBe(row()));
  });
});

const lost = () => Promise.reject(new Error('lost'));

/** Each change whose answer is lost, up to its dialog being gone. The list is then read again. */
const UNANSWERED = {
  'a mark by hand': async () => {
    vi.mocked(markLearnerAction).mockImplementation(lost);
    await mark();
    await press('Cancel');
  },
  'taking a mark back': async () => {
    vi.mocked(unmarkLearnerAction).mockImplementation(lost);
    await takeBack();
  },
  'a new due date': async () => {
    vi.mocked(changeOwnDueAction).mockImplementation(lost);
    await changeDue();
    await press('Cancel');
  },
};

describe.each(Object.entries(UNANSWERED))('the focus, when no answer came to %s', (_, change) => {
  it('moves to the list when the learner has left it', async () => {
    leaves([]);
    await change();
    expect(await screen.findByText('Nobody is overdue')).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(list()));
  });

  it('stays on the learner who is still there', async () => {
    router.refresh.mockImplementationOnce(() => show([{ ...first }]));
    await change();
    await waitFor(() => expect(router.refresh).toHaveBeenCalled());
    await waitFor(() => expect(document.activeElement).toBe(row()));
  });
});

it('refreshes after refusing removal of a renewed enrollment and uses the reviewed row', async () => {
  const review = 'a'.repeat(64);
  first = aLearner({ removalReview: review });
  vi.mocked(removeLearnerAction).mockResolvedValue({ kind: 'review_changed' });
  renderInTheme(<Page />);
  await press('Grace Mbeki');
  await press('Remove from course');
  act(() => show([aLearner({ removalReview: 'b'.repeat(64) })]));
  await press('Remove');

  expect(removeLearnerAction).toHaveBeenCalledWith('c1', first.userId, review);
  expect(await screen.findByText(/Review the learner again/)).toBeTruthy();
  expect(router.refresh).toHaveBeenCalledTimes(1);
});

it('refreshes an older roster without sending an unreviewed removal', async () => {
  first = aLearner({ removalReview: undefined });
  await remove();
  expect(removeLearnerAction).not.toHaveBeenCalled();
  expect(await screen.findByText(/Review the learner again/)).toBeTruthy();
  expect(router.refresh).toHaveBeenCalledTimes(1);
});
