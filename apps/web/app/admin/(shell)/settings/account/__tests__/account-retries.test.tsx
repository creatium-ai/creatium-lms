import type { MySignIn } from '@open-lms/contracts';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { resetNavigation } from '../../../../../../test/next-navigation';
import { renderInTheme } from '../../../../../../test/render';
import { entryByKey } from '../../../../_menu/menu';
import { AccountScreen } from '../AccountScreen';
import { savePasswordAction, turnOffTwoStepAction, type ChangeResult } from '../actions';
import { addressesOf } from '../addresses';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../../../test/next-navigation')).navigationMock,
);
vi.mock('../actions', () => ({ savePasswordAction: vi.fn(), turnOffTwoStepAction: vi.fn() }));

const entry = entryByKey('account');
const account: MySignIn = {
  fresh: true,
  password: { set: true, canChange: true },
  twoStep: { on: true, canTurnOn: false, canTurnOff: true },
};
const typed = 'Blue ridge 47';
const saved = { kind: 'done', signIn: account } as const;
const show = (openPassword = true) =>
  renderInTheme(
    <AccountScreen
      entry={entry}
      initial={account}
      openPassword={openPassword}
      addresses={addressesOf('/auth/sign-in', entry.path)}
    />,
  );
const field = () => screen.getByLabelText<HTMLInputElement>('New password');
const button = (name: string) => screen.getByRole('button', { name });

beforeEach(() => {
  resetNavigation(entry.path);
  vi.mocked(savePasswordAction).mockReset();
  vi.mocked(turnOffTwoStepAction).mockReset();
});
afterEach(cleanup);

it('sends one password change for two presses before the saving notice appears', async () => {
  const answer = Promise.withResolvers<ChangeResult>();
  vi.mocked(savePasswordAction).mockReturnValue(answer.promise);
  show();
  await userEvent.type(field(), typed);
  const save = button('Save password');
  act(() => {
    fireEvent.click(save);
    fireEvent.click(save);
  });
  expect(savePasswordAction).toHaveBeenCalledExactlyOnceWith({ password: typed });
  await act(async () => answer.resolve(saved));
  expect(screen.getByText('Your password is saved.')).toBeTruthy();
});

it('keeps the submitted password intact while saving and allows corrections after a refusal', async () => {
  const answer = Promise.withResolvers<ChangeResult>();
  vi.mocked(savePasswordAction).mockReturnValue(answer.promise);
  show();
  await userEvent.type(field(), typed);
  await userEvent.click(button('Save password'));
  await userEvent.type(field(), 'x');
  expect(field().value).toBe(typed);
  await act(async () => answer.resolve({ kind: 'password' }));
  expect(screen.getByText(/password was not accepted/)).toBeTruthy();
  await userEvent.type(field(), '7');
  expect(field().value).toBe(typed + '7');
  expect(screen.queryByText(/password was not accepted/)).toBeNull();
});

it('can retry the same password with Enter alone after losing the first reply', async () => {
  vi.mocked(savePasswordAction)
    .mockRejectedValueOnce(new Error('lost'))
    .mockResolvedValueOnce(saved);
  const user = userEvent.setup();
  show();
  await waitFor(() => expect(document.activeElement).toBe(field()));
  await user.keyboard(typed + '{Enter}');
  expect(await screen.findByText(/may already be the one that works/)).toBeTruthy();
  await user.keyboard('{Enter}');
  expect(await screen.findByText('Your password is saved.')).toBeTruthy();
  expect(savePasswordAction).toHaveBeenCalledTimes(2);
  expect(savePasswordAction).toHaveBeenLastCalledWith({ password: typed });
});

it('requires a new sign-in if the session expires while turning off two-step sign-in', async () => {
  vi.mocked(turnOffTwoStepAction).mockResolvedValue({ kind: 'sign_in_again' });
  show(false);
  await userEvent.click(button('Turn off'));
  const question = within(screen.getByRole('alertdialog'));
  await userEvent.click(question.getByRole('button', { name: 'Turn off' }));
  await screen.findByRole('dialog', { name: 'Sign in again first' });
  await userEvent.keyboard('{Escape}');
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(button('Turn off')).toBeTruthy();
  expect(screen.queryByText('Two-step sign-in is off.')).toBeNull();
  expect(turnOffTwoStepAction).toHaveBeenCalledTimes(1);
});
