import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { navigation, resetNavigation } from '../../../../../../../test/next-navigation';
import { renderInTheme } from '../../../../../../../test/render';
import { aToken, TOKEN_ID } from '../../../../../../../test/sign-in';
import { createTokenAction, revokeTokenAction } from '../../_actions/actions';
import type { CreateResult } from '../../_actions/tokens';
import { SyncCard } from '../SyncCard';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../../../../test/next-navigation')).navigationMock,
);
vi.mock('../../_actions/actions', () => ({
  createTokenAction: vi.fn(),
  revokeTokenAction: vi.fn(),
}));

const created = { kind: 'created', id: TOKEN_ID, token: 'one-time-value' } as const;
const button = (name: string | RegExp) => screen.getByRole('button', { name });
const card = (items = [aToken()]) => (
  <SyncCard view={{ address: null, tokens: { kind: 'list', items } }} />
);
const name = () => screen.getByRole<HTMLInputElement>('textbox', { name: 'Name' });
async function start() {
  renderInTheme(card([]));
  await userEvent.click(button(/^Account sync/));
  await userEvent.click(button('Create token'));
  await userEvent.type(name(), 'Staff');
}

beforeEach(() => {
  resetNavigation('/admin/settings/sign-in');
  vi.mocked(createTokenAction).mockReset();
  vi.mocked(revokeTokenAction).mockReset();
});
afterEach(cleanup);

it('creates just one directory token when the form is submitted twice together', async () => {
  const answer = Promise.withResolvers<CreateResult>();
  vi.mocked(createTokenAction).mockReturnValue(answer.promise);
  await start();
  const form = screen.getByRole('form', { name: 'Create a token' });
  act(() => {
    fireEvent.submit(form);
    fireEvent.submit(form);
  });
  expect(createTokenAction).toHaveBeenCalledExactlyOnceWith({ label: 'Staff' });
  await act(async () => answer.resolve(created));
  expect(screen.getByText(created.token)).toBeTruthy();
});

it('warns that a token may exist after a lost reply without showing a secret or resubmitting', async () => {
  vi.mocked(createTokenAction).mockRejectedValue(new Error('offline'));
  await start();
  await userEvent.keyboard('{Enter}');
  const dialog = within(screen.getByRole('dialog'));
  expect((await dialog.findByRole('alert')).textContent).toMatch(
    /do not know whether this was saved.*Reload/,
  );
  expect(name().value).toBe('Staff');
  expect(dialog.queryByRole('button', { name: 'Copy token' })).toBeNull();
  await userEvent.keyboard('{Escape}');
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(screen.queryByText('The token was made.')).toBeNull();
  expect(createTokenAction).toHaveBeenCalledTimes(1);
});

it('reloads after an uncertain revocation without revoking again or keeping the warning', async () => {
  vi.mocked(revokeTokenAction).mockRejectedValue(new Error('offline'));
  const { rerender } = renderInTheme(card());
  await userEvent.click(button(/^Account sync/));
  await userEvent.click(button('Revoke the token Directory sync'));
  await userEvent.click(button('Revoke token'));
  const reload = await screen.findByRole('button', { name: 'Reload' });
  expect(navigation.refresh).not.toHaveBeenCalled();
  await userEvent.click(reload);
  expect(navigation.refresh).toHaveBeenCalledTimes(1);
  rerender(card([aToken({ revokedAt: '2026-12-02T12:00:00Z' })]));
  expect(screen.queryByRole('alert')).toBeNull();
  expect(screen.getByRole('listitem').textContent).toMatch(/Directory sync.*Revoked/);
  // The question can still be closing.
  await waitFor(() => expect(screen.queryByRole('button', { name: /^Revoke/ })).toBeNull());
  expect(revokeTokenAction).toHaveBeenCalledExactlyOnceWith(TOKEN_ID);
});
