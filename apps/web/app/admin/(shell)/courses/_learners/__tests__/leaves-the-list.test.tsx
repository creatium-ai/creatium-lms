import type { LearnerProgress } from '@open-lms/contracts';
import { act, cleanup, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState, type JSX } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { aLearner } from '../../../../../../test/courses';
import { renderInTheme } from '../../../../../../test/render';
import { changeOwnDueAction, removeLearnerAction } from '../../_actions/actions';
import { LearnersSection } from '../LearnersSection';
import { toRow } from '../model';

const router = { push: vi.fn(), replace: vi.fn(), refresh: vi.fn() };
vi.mock('next/navigation', () => ({
  useRouter: () => router,
  usePathname: () => '/admin/courses/c1',
}));
vi.mock('../../_actions/actions', () => ({
  changeOwnDueAction: vi.fn(),
  removeLearnerAction: vi.fn(),
}));

const PAST = '2020-03-01T23:59:59.000Z';
const grace = aLearner({ dueAt: PAST, ownDueAt: PAST });
let show: (learners: LearnerProgress[]) => void;

function Page(): JSX.Element {
  const [learners, setLearners] = useState([grace]);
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

beforeEach(() => {
  vi.resetAllMocks();
});
afterEach(cleanup);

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
    renderInTheme(<Page />);
    await press('Grace Mbeki');
    await press('Change due date');
    await userEvent.click(screen.getByRole('checkbox', { name: 'Set a due date' }));
    await press('Save');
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
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Grace Mbeki' })),
    );
  });
});
