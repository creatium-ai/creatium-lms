import { act, cleanup, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../../../test/render';
import { AddChosenToGroup } from '../AddChosenToGroup';

const actions = vi.hoisted(() => ({ findHandGroupsAction: vi.fn(), addMembersAction: vi.fn() }));
vi.mock('../../groups/_actions/actions', () => actions);
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

const pageOf = (id: string, name: string, next: string | null = null) => ({
  kind: 'found',
  items: [{ id, name, memberCount: 2 }],
  next,
});

const button = (name: string | RegExp) => screen.getByRole('button', { name });
const option = (name: string) => screen.findByRole('option', { name });
const search = () => screen.getByRole('combobox', { name: 'Search groups by name' });

async function openPicker() {
  renderInTheme(<AddChosenToGroup chosen={new Map([['maya', 'Maya Ruiz']])} onClose={vi.fn()} />);
  const user = userEvent.setup();
  await user.click(button(/^Group/));
  return user;
}

beforeEach(() => vi.resetAllMocks());
afterEach(cleanup);

describe('paging through groups', () => {
  it('keeps the current cursor when an earlier response for the same search comes back late', async () => {
    const oldPage = Promise.withResolvers<ReturnType<typeof pageOf>>();
    actions.findHandGroupsAction
      .mockReturnValueOnce(oldPage.promise)
      .mockResolvedValueOnce(pageOf('support', 'Support'))
      .mockResolvedValueOnce(pageOf('sales', 'Sales', 'current-next'))
      .mockImplementation(async (_query: string, after: string | null) =>
        after === 'current-next' ? pageOf('west', 'West') : pageOf('old', 'Obsolete group'),
      );
    const user = await openPicker();
    expect(actions.findHandGroupsAction).toHaveBeenLastCalledWith('', null);
    await user.type(search(), 'support');
    await option('Support');
    await user.clear(search());
    await option('Sales');

    await act(async () => oldPage.resolve(pageOf('old', 'Discarded first page', 'old-next')));
    expect(screen.queryByRole('option', { name: 'Discarded first page' })).toBeNull();
    await user.click(button('Next page'));
    expect(actions.findHandGroupsAction).toHaveBeenLastCalledWith('', 'current-next');
    await option('West');
    await user.click(search());
    await user.keyboard('{ArrowDown}{Enter}');
    expect(button(/^Group/).textContent).toContain('West');
  });

  it('retries the same page after group loading fails', async () => {
    const nextPage = Promise.withResolvers<{ kind: 'failed' }>();
    actions.findHandGroupsAction
      .mockResolvedValueOnce(pageOf('sales', 'Sales', 'next'))
      .mockReturnValueOnce(nextPage.promise)
      .mockResolvedValueOnce(pageOf('west', 'West'));
    const user = await openPicker();
    await option('Sales');
    await user.click(button('Next page'));
    expect(screen.getByRole('status').textContent).toBe('Loading results');
    await act(async () => nextPage.resolve({ kind: 'failed' }));
    expect((await screen.findByRole('alert')).textContent).toContain('Groups could not be loaded.');
    await user.click(button('Retry'));
    expect(actions.findHandGroupsAction).toHaveBeenLastCalledWith('', 'next');
    expect(await option('West')).toBeTruthy();
  });
});
