import type { Group } from '@open-lms/contracts';
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { aGroup, GROUP_ID } from '../../../../../../../test/groups';
import { renderInTheme } from '../../../../../../../test/render';
import { DeleteSection } from '../DeleteSection';
import { useGroupChanges } from '../useGroupChanges';

const router = { push: vi.fn(), refresh: vi.fn() };
vi.mock('next/navigation', () => ({ useRouter: () => router }));
const action = vi.hoisted(() => vi.fn());
vi.mock('../../_actions/actions', () => ({ deleteGroupAction: action }));

const FIRST = '2026-10-02T09:00:00.123Z';
const LATER = '2026-10-09T10:30:00.456Z';

function Section({ group }: { group: Group }) {
  return <DeleteSection group={group} changes={useGroupChanges()} onLeaving={vi.fn()} />;
}
const show = (group = aGroup()) => renderInTheme(<Section group={group} />);
const question = () => within(screen.getByRole('alertdialog'));
const ask = () => userEvent.click(screen.getByRole('button', { name: 'Delete group' }));
const confirm = () => userEvent.click(question().getByRole('button', { name: 'Delete group' }));

beforeEach(() => {
  action.mockReset();
  router.push.mockReset();
});
afterEach(cleanup);

it('keeps the question open with the new number, and a second press is about that one', async () => {
  action.mockResolvedValueOnce({
    kind: 'moved',
    group: aGroup({ memberCount: 3, lastAddedAt: LATER }),
  });
  show();
  await ask();
  expect(question().getByText(/^2 people are in it/)).toBeTruthy();
  await confirm();
  expect(action).toHaveBeenCalledWith(GROUP_ID, { seenMembers: 2, seenLastAddedAt: FIRST });

  const told = (await question().findByRole('alert')).textContent;
  expect(told).toMatch(/were changed after you opened it, so the group was not deleted/);
  expect(question().getByText(/^3 people are in it/)).toBeTruthy();
  expect(router.push).not.toHaveBeenCalled();

  action.mockResolvedValueOnce({ kind: 'deleted' });
  await confirm();
  expect(action).toHaveBeenLastCalledWith(GROUP_ID, { seenMembers: 3, seenLastAddedAt: LATER });
  await waitFor(() => expect(router.push).toHaveBeenCalled());
});

it('says it for the same number too, when other people are in it', async () => {
  action.mockResolvedValueOnce({ kind: 'moved', group: aGroup({ lastAddedAt: LATER }) });
  show();
  await ask();
  await confirm();
  expect(await question().findByRole('alert')).toBeTruthy();
  expect(question().getByText(/^2 people are in it/)).toBeTruthy();
});

it('asks anew after it was closed, with the number on the page', async () => {
  action.mockResolvedValueOnce({ kind: 'moved', group: aGroup({ memberCount: 3 }) });
  const { rerender } = show();
  await ask();
  await confirm();
  await question().findByRole('alert');
  await userEvent.click(question().getByRole('button', { name: 'Cancel' }));
  await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
  rerender(<Section group={aGroup({ memberCount: 4 })} />);
  await ask();
  expect(question().queryByRole('alert')).toBeNull();
  expect(question().getByText(/^4 people are in it/)).toBeTruthy();
});

it('sends `none` for a group nobody is in', async () => {
  action.mockResolvedValueOnce({ kind: 'deleted' });
  show(aGroup({ memberCount: 0, lastAddedAt: null }));
  await ask();
  await confirm();
  expect(action).toHaveBeenCalledWith(GROUP_ID, { seenMembers: 0, seenLastAddedAt: 'none' });
});
