import { cleanup, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GROUP_ID } from '../../../../../../../test/groups';
import { renderInTheme } from '../../../../../../../test/render';
import { MAYBE_YOURS } from '../../../../../../_ui/lost-answer';
import { NewGroup } from '../NewGroup';

const router = { push: vi.fn(), replace: vi.fn(), refresh: vi.fn() };
vi.mock('next/navigation', () => ({ useRouter: () => router, usePathname: () => '/' }));
const actions = vi.hoisted(() => ({ makeGroupAction: vi.fn() }));
vi.mock('../../_actions/actions', () => actions);

const name = () => screen.getByRole('textbox', { name: 'Name' });
const make = () => userEvent.click(screen.getByRole('button', { name: 'Make group' }));

beforeEach(() => {
  [...Object.values(router), actions.makeGroupAction].forEach((mock) => mock.mockReset());
  renderInTheme(<NewGroup />);
});
afterEach(cleanup);

describe('making a group', () => {
  it('starts at the name, sends both fields and goes to the new group', async () => {
    actions.makeGroupAction.mockResolvedValue({ kind: 'created', id: GROUP_ID });
    expect(document.activeElement).toBe(name());
    await userEvent.type(name(), 'Field  sales');
    await make();
    expect(actions.makeGroupAction).toHaveBeenCalledWith({
      name: 'Field sales',
      description: null,
      key: expect.any(String),
    });
    await waitFor(() =>
      expect(router.push).toHaveBeenCalledWith(`/admin/people/groups/${GROUP_ID}?created=1`),
    );
  });

  it('does not send a group without a name', async () => {
    await make();
    expect(
      screen.getByText('Give the group a name of up to 200 characters, with no hidden ones.'),
    ).toBeTruthy();
    expect(actions.makeGroupAction).not.toHaveBeenCalled();
  });

  it('does not send a blank braille name', async () => {
    actions.makeGroupAction.mockResolvedValue({ kind: 'created', id: GROUP_ID });
    await userEvent.type(name(), '\u2800');
    await make();
    expect(actions.makeGroupAction).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(name());
  });

  it.each([
    ['name_taken', /Another group already has this name/],
    ['not_allowed', /You are not allowed to change groups/],
  ])('says why it was refused: %s', async (reason, text) => {
    actions.makeGroupAction.mockResolvedValue({ kind: 'refused', reason, requestId: null });
    await userEvent.type(name(), 'Field sales');
    await make();
    expect(await screen.findByText(text)).toBeTruthy();
    expect(router.push).not.toHaveBeenCalled();
  });

  it('says that the name may be from a try without an answer, once the rest was changed', async () => {
    const taken = { kind: 'refused', reason: 'name_taken', requestId: null };
    actions.makeGroupAction.mockRejectedValueOnce(new Error('lost')).mockResolvedValue(taken);
    await userEvent.type(name(), 'Field sales');
    await make();
    await screen.findByText(/do not know whether this was saved/);
    // Other words have another key, so the API sees a second group with the same name.
    await userEvent.type(screen.getByRole('textbox', { name: /Description/ }), 'All of the north');
    await make();
    const [first, second] = actions.makeGroupAction.mock.calls.map(([body]) => body.key);
    expect(second).not.toBe(first);
    expect(await screen.findByText(MAYBE_YOURS)).toBeTruthy();
    expect(document.activeElement).toBe(name());
    await userEvent.type(name(), ' west');
    await make();
    expect(await screen.findByText(/Another group already has this name/)).toBeTruthy();
  });

  it('goes to the group the first try made when its answer was lost', async () => {
    const made = new Map<string, string>();
    // The API knows a second send by its key. Without one the name is simply taken.
    actions.makeGroupAction.mockImplementation(async ({ name: called, key }) => {
      const isTaken = made.has(called) && (key === undefined || made.get(called) !== key);
      if (isTaken) {
        return { kind: 'refused', reason: 'name_taken', requestId: null };
      }
      if (!made.has(called)) {
        made.set(called, key);
        throw new Error('the answer was lost');
      }
      return { kind: 'created', id: GROUP_ID };
    });
    await userEvent.type(name(), 'Field sales');
    await make();
    expect(await screen.findByText(/We could not reach the server/)).toBeTruthy();
    await make();
    await waitFor(() => expect(router.push).toHaveBeenCalled());
    expect(made.size).toBe(1);
  });

  it('asks for another group once something else is typed', async () => {
    actions.makeGroupAction.mockRejectedValue(new Error('the answer was lost'));
    await userEvent.type(name(), 'Field sales');
    await make();
    await make();
    await userEvent.type(name(), ' west');
    await make();
    const keys = actions.makeGroupAction.mock.calls.map(([body]) => body.key);
    expect(keys[1]).toBe(keys[0]);
    expect(keys[2]).not.toBe(keys[0]);
  });

  it('asks who is signed in again after a sign-out', async () => {
    const reason = 'signed_out';
    actions.makeGroupAction.mockResolvedValue({ kind: 'refused', reason, requestId: null });
    await userEvent.type(name(), 'Field sales');
    await make();
    await waitFor(() => expect(router.refresh).toHaveBeenCalled());
  });
});
