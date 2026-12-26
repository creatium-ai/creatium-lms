import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState, type JSX } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../../../test/render';
import { changeRuleDueAction } from '../../_actions/actions';
import { AssignedSection } from '../AssignedSection';
import type { AssignedRow } from '../model';

const router = { push: vi.fn(), replace: vi.fn(), refresh: vi.fn() };
vi.mock('next/navigation', () => ({ useRouter: () => router }));
vi.mock('../../_actions/actions', () => ({ changeRuleDueAction: vi.fn() }));

const SEEN = { kind: 'relative', days: 14 } as const;
const THEIRS = { kind: 'fixed', at: '2990-05-12T23:59:59.000Z' } as const;
const club = (due: AssignedRow['due']): AssignedRow => ({
  id: 'r1',
  name: 'Book club',
  caption: 'Group',
  due,
});
let show: (rows: AssignedRow[]) => void;

function Page(): JSX.Element {
  const [rows, setRows] = useState([club(SEEN)]);
  show = setRows;
  return <AssignedSection courseId="c1" view={{ kind: 'assigned', rows, more: false }} canAssign />;
}

const send = vi.mocked(changeRuleDueAction);
const press = (name: string) => userEvent.click(screen.getByRole('button', { name }));
async function saveWhile(now: AssignedRow[]): Promise<void> {
  send.mockResolvedValueOnce({ kind: 'moved' });
  router.refresh.mockImplementationOnce(() => show(now));
  renderInTheme(<Page />);
  await press('Actions for Book club');
  await userEvent.click(screen.getByRole('menuitem', { name: 'Change due date' }));
  await press('Save');
}
const says = (text: string) =>
  waitFor(() =>
    expect(within(screen.getByRole('dialog')).getByRole('alert').textContent).toContain(text),
  );

beforeEach(() => {
  vi.resetAllMocks();
});
afterEach(cleanup);

describe('the due date of a group that somebody else changed', () => {
  it('is read from the list again, and the next save goes over that one', async () => {
    await saveWhile([club(THEIRS)]);
    await says('it is 12 May 2990 now');
    send.mockResolvedValueOnce({ kind: 'done' });
    await press('Save');
    expect(send.mock.calls).toEqual([
      ['c1', 'r1', SEEN, SEEN],
      ['c1', 'r1', SEEN, THEIRS],
    ]);
  });

  it('is said in days when it is a number of days now', async () => {
    await saveWhile([club({ kind: 'relative', days: 30 })]);
    await says('it is now 30 days after each person gets it. Your change is not saved.');
  });

  it('keeps the dialog open when the group is not in the list any more', async () => {
    await saveWhile([]);
    await says('Reload the page to see what it is now.');
  });
});
