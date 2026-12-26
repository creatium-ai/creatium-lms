import type { LearnerProgress } from '@open-lms/contracts';
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState, type JSX } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { aLearner } from '../../../../../../test/courses';
import { renderInTheme } from '../../../../../../test/render';
import { changeOwnDueAction } from '../../_actions/actions';
import { LearnersSection } from '../LearnersSection';
import { toRow } from '../model';

const router = { push: vi.fn(), replace: vi.fn(), refresh: vi.fn() };
vi.mock('next/navigation', () => ({
  useRouter: () => router,
  usePathname: () => '/admin/courses/c1',
}));
vi.mock('../../_actions/actions', () => ({ changeOwnDueAction: vi.fn() }));

const SEEN = '2990-03-01T23:59:59.000Z';
const THEIRS = '2990-05-12T23:59:59.000Z';
const due = (at: string): Partial<LearnerProgress> => ({ dueAt: at, ownDueAt: at });
let show: (learners: LearnerProgress[]) => void;

function Page(): JSX.Element {
  const [learners, setLearners] = useState([aLearner(due(SEEN))]);
  show = setLearners;
  return (
    <LearnersSection
      course={{ id: 'c1', title: 'Price talk' }}
      view={{
        kind: 'learners',
        status: 'all',
        rows: learners.map(toRow),
        after: null,
        next: null,
      }}
      base="/admin/courses/c1?tab=people"
      abilities={{ enrol: false, remove: true } as never}
    />
  );
}

const send = vi.mocked(changeOwnDueAction);
const save = () => userEvent.click(screen.getByRole('button', { name: 'Save' }));
async function saveWhile(now: LearnerProgress[]): Promise<void> {
  send.mockResolvedValueOnce({ kind: 'moved' });
  router.refresh.mockImplementationOnce(() => show(now));
  renderInTheme(<Page />);
  await userEvent.click(screen.getByRole('button', { name: 'Grace Mbeki' }));
  await userEvent.click(screen.getByRole('button', { name: 'Change due date' }));
  await save();
}
const says = (text: string) =>
  waitFor(() =>
    expect(within(screen.getByRole('dialog')).getByRole('alert').textContent).toContain(text),
  );

beforeEach(() => {
  vi.resetAllMocks();
});
afterEach(cleanup);

describe('the due date of one person that somebody else changed', () => {
  it('is read from the list again, and the next save goes over that one', async () => {
    await saveWhile([aLearner(due(THEIRS))]);
    await says('it is 12 May 2990 now');
    send.mockResolvedValueOnce({ kind: 'done' });
    await save();
    const { userId } = aLearner();
    const [seen, theirs] = [SEEN, THEIRS].map((at) => ({ kind: 'fixed', at }));
    expect(send.mock.calls).toEqual([
      ['c1', userId, seen, seen],
      ['c1', userId, seen, theirs],
    ]);
  });

  it.each([
    ['is not on this page any more', []],
    ['has it only from a group by now', [aLearner({ dueAt: THEIRS, byHand: false })]],
  ])('keeps the dialog open when the person %s', async (_case, now) => {
    await saveWhile(now);
    await says('Reload the page to see what it is now.');
    expect(screen.getByRole('dialog').textContent).toContain('Due date for Grace Mbeki');
  });
});
