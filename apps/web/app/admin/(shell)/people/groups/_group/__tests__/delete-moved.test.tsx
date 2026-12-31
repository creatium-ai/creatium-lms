import type { Group } from '@open-lms/contracts';
import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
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

const FIRST = 'a'.repeat(64);
const LATER = 'b'.repeat(64);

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
    group: aGroup({ memberCount: 3, membersHash: LATER }),
  });
  show();
  await ask();
  expect(question().getByText(/^2 people are in it/)).toBeTruthy();
  await confirm();
  expect(action).toHaveBeenCalledWith(GROUP_ID, { seenMembersHash: FIRST });

  const told = (await question().findByRole('alert')).textContent;
  expect(told).toMatch(/were changed after you opened it, so the group was not deleted/);
  expect(question().getByText(/^3 people are in it/)).toBeTruthy();
  expect(router.push).not.toHaveBeenCalled();

  action.mockResolvedValueOnce({ kind: 'deleted' });
  await confirm();
  expect(action).toHaveBeenLastCalledWith(GROUP_ID, { seenMembersHash: LATER });
  await waitFor(() => expect(router.push).toHaveBeenCalled());
});

it('says it for the same number too, when other people are in it', async () => {
  action.mockResolvedValueOnce({ kind: 'moved', group: aGroup({ membersHash: LATER }) });
  show();
  await ask();
  await confirm();
  expect(await question().findByRole('alert')).toBeTruthy();
  expect(question().getByText(/^2 people are in it/)).toBeTruthy();
});

it('keeps the shown membership until the server asks for confirmation of the refreshed group', async () => {
  const refreshed = aGroup({ membersHash: LATER });
  action.mockImplementation(async (_group, { seenMembersHash }) =>
    seenMembersHash === LATER ? { kind: 'deleted' } : { kind: 'moved', group: refreshed },
  );
  const { rerender } = show();
  await ask();
  expect(question().getByText(/^2 people are in it/)).toBeTruthy();
  rerender(<Section group={refreshed} />);
  expect(question().getByText(/^2 people are in it/)).toBeTruthy();
  await confirm();
  expect(action).toHaveBeenCalledExactlyOnceWith(GROUP_ID, { seenMembersHash: FIRST });
  expect(await question().findByRole('alert')).toBeTruthy();
  expect(router.push).not.toHaveBeenCalled();
  await confirm();
  expect(action).toHaveBeenLastCalledWith(GROUP_ID, { seenMembersHash: LATER });
  await waitFor(() => expect(router.push).toHaveBeenCalled());
});

it('does not transfer an open confirmation to another group or reopen it on return', async () => {
  const { rerender } = show();
  await ask();
  rerender(<Section group={aGroup({ id: '22222222-2222-4222-8222-222222222299' })} />);
  await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
  expect(action).not.toHaveBeenCalled();
  rerender(<Section group={aGroup()} />);
  expect(screen.queryByRole('alertdialog')).toBeNull();
});

it('discards a late membership warning after leaving the group with a delete in progress', async () => {
  const reply = Promise.withResolvers<{ kind: 'moved'; group: Group }>();
  action.mockReturnValueOnce(reply.promise);
  const { rerender } = show();
  await ask();
  await confirm();
  expect(action).toHaveBeenCalledExactlyOnceWith(GROUP_ID, { seenMembersHash: FIRST });
  rerender(<Section group={aGroup({ id: '22222222-2222-4222-8222-222222222299' })} />);
  await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
  rerender(<Section group={aGroup()} />);
  await act(async () => reply.resolve({ kind: 'moved', group: aGroup({ membersHash: LATER }) }));
  expect(screen.queryByRole('alertdialog')).toBeNull();
  expect(router.push).not.toHaveBeenCalled();
});

it('does not mark the group as leaving when the change was not admitted', async () => {
  const onLeaving = vi.fn();
  const run = vi.fn().mockResolvedValue(null);
  renderInTheme(
    <DeleteSection
      group={aGroup()}
      changes={{ pending: null, message: null, say: vi.fn(), run }}
      onLeaving={onLeaving}
    />,
  );
  await ask();
  await confirm();
  expect(run).toHaveBeenCalledTimes(1);
  expect(action).not.toHaveBeenCalled();
  expect(onLeaving).not.toHaveBeenCalled();
  expect(screen.getByRole('alertdialog')).toBeTruthy();
});

it('asks anew after it was closed, with the number on the page', async () => {
  action.mockResolvedValueOnce({ kind: 'moved', group: aGroup({ memberCount: 3 }) });
  const { rerender } = show();
  await ask();
  await confirm();
  await question().findByRole('alert');
  await userEvent.click(question().getByRole('button', { name: 'Cancel' }));
  await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
  rerender(<Section group={aGroup({ memberCount: 4, membersHash: LATER })} />);
  await ask();
  expect(question().queryByRole('alert')).toBeNull();
  expect(question().getByText(/^4 people are in it/)).toBeTruthy();
  action.mockResolvedValueOnce({ kind: 'deleted' });
  await confirm();
  expect(action).toHaveBeenLastCalledWith(GROUP_ID, { seenMembersHash: LATER });
});
