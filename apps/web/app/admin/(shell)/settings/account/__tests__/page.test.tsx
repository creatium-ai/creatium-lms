import { CHANGE_CUT_OFF, type MySignIn } from '@open-lms/contracts';
import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { signedInAs } from '../../../../../../test/me';
import { navigation, resetNavigation } from '../../../../../../test/next-navigation';
import { renderInTheme } from '../../../../../../test/render';
import type { ApiFailure } from '../../../../../_api/call';
import { loadMe } from '../../../../../_api/me';
import {
  deleteMyGoogle,
  deleteMyTwoStep,
  putMyPassword,
  readMySignIn,
} from '../../../../../_api/my-sign-in';
import { loadLmsRows } from '../../../../../_lms/rows';
import { addressesOf } from '../addresses';
import AccountPage from '../page';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../../../test/next-navigation')).navigationMock,
);
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('../../../../../_api/me', () => ({ loadMe: vi.fn() }));
vi.mock('../../../../../_lms/rows', () => ({ loadLmsRows: vi.fn() }));
vi.mock('../../../../../_api/my-sign-in', () => ({
  readMySignIn: vi.fn(),
  putMyPassword: vi.fn(),
  deleteMyTwoStep: vi.fn(),
  deleteMyGoogle: vi.fn(),
}));

const TYPED = ['Cloud', 'Grove', '47'].join(' ');
const SHORTEST = 'Use at least 8 characters.';
const PATH = '/admin/settings/account';
const START: MySignIn = {
  password: { set: false, canChange: true },
  twoStep: { on: false, canTurnOn: true, canTurnOff: false },
  fresh: true,
};
const ON: MySignIn = {
  ...START,
  password: { set: true, canChange: true },
  twoStep: { on: true, canTurnOn: false, canTurnOff: true },
};
const refused = (code: ApiFailure['code'], status = 400) => ({
  ok: false as const,
  failure: { code, status, requestId: null },
});
const open = async (signIn: MySignIn, query: Record<string, string> = {}) => {
  vi.mocked(readMySignIn).mockResolvedValue({ ok: true, data: signIn });
  return renderInTheme(await AccountPage({ searchParams: Promise.resolve(query) }));
};
const click = (name: string) => userEvent.click(screen.getByRole('button', { name }));
const field = () => screen.getByLabelText<HTMLInputElement>('New password');

beforeEach(() => {
  resetNavigation(PATH);
  vi.resetAllMocks();
  vi.mocked(loadMe).mockResolvedValue(signedInAs('manager'));
});
afterEach(cleanup);

it('makes a first password from one field, for anyone who may open the admin area', async () => {
  vi.mocked(putMyPassword).mockResolvedValue({
    ok: true,
    data: { ...START, password: { set: true, canChange: true } },
  });
  await open(START);
  expect(screen.getByText('Not set')).toBeTruthy();
  await click('Create password');
  await userEvent.type(field(), 'short');
  await click('Save password');
  expect(field()).toBe(document.activeElement);
  // Once, and as the error.
  expect(screen.getByText(SHORTEST).getAttribute('role')).toBe('alert');
  expect(putMyPassword).not.toHaveBeenCalled();
  await userEvent.clear(field());
  await userEvent.type(field(), TYPED);
  await click('Save password');
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(putMyPassword).toHaveBeenCalledExactlyOnceWith({ password: TYPED });
  expect(screen.getByText('Your password is saved.')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Change password' })).toBeTruthy();
});

it.each([
  ['validation_failed', /not accepted/],
  ['conflict', /cannot be changed here/],
  ['too_many_requests', /Wait a minute/],
  ['internal', /could not be saved/],
  ['auth_unavailable', /could not be saved/],
] as const)('keeps the form open and says what to do after %s', async (code, words) => {
  vi.mocked(putMyPassword).mockResolvedValue(refused(code));
  await open(ON);
  await click('Change password');
  await userEvent.type(field(), TYPED);
  await click('Save password');
  await waitFor(() =>
    expect(
      screen
        .getAllByRole('alert')
        .map((one) => one.textContent)
        .join(''),
    ).toMatch(words),
  );
  expect(field().value).toBe(TYPED);
});

const LOST = { ok: false, failure: { code: 'unreachable', status: 0, requestId: null } } as const;
const UNREADABLE = {
  ok: false,
  failure: { code: 'unexpected', status: 200, requestId: null },
} as const;

const DOWN = refused('auth_unavailable', 503);
const CUT_OFF = { ...DOWN, failure: { ...DOWN.failure, paths: [CHANGE_CUT_OFF] } };

it.each([
  ['no answer came', () => Promise.resolve(LOST)],
  ['the sign-in server went silent during the change', () => Promise.resolve(CUT_OFF)],
  ['the answer could not be read', () => Promise.resolve(UNREADABLE)],
  ['the browser got none', () => Promise.reject(new Error('private'))],
])('says that the new password may already work when %s', async (_why, answer) => {
  vi.mocked(putMyPassword).mockImplementation(answer);
  await open(ON);
  await click('Change password');
  await userEvent.type(field(), TYPED);
  await click('Save password');
  expect(
    await screen.findByText(
      'No answer came, so your new password may already be the one that works. Save it again to be sure.',
    ),
  ).toBeTruthy();
  expect(field().value).toBe(TYPED);
  expect({ ...sessionStorage, ...localStorage }).toEqual({});
});

it.each([
  ['no answer came', LOST],
  ['the sign-in server went silent during the change', CUT_OFF],
])('says that two-step sign-in may be off already when %s', async (_why, answer) => {
  vi.mocked(deleteMyTwoStep).mockResolvedValue(answer);
  await open(ON);
  await click('Turn off');
  const asked = within(screen.getByRole('alertdialog'));
  await userEvent.click(asked.getByRole('button', { name: 'Turn off' }));
  expect(
    await screen.findByText(
      'No answer came, so two-step sign-in may already be off. Reload the page to see.',
    ),
  ).toBeTruthy();
});

it('asks to sign in again when the last sign-in is too long ago', async () => {
  await open({ ...START, fresh: false });
  await click('Create password');
  expect(screen.getByRole('dialog', { name: 'Sign in again first' })).toBeTruthy();
  expect(screen.queryByLabelText('New password')).toBeNull();
  cleanup();
  vi.mocked(putMyPassword).mockResolvedValue(refused('sign_in_again'));
  await open(START);
  await click('Create password');
  await userEvent.type(field(), TYPED);
  await click('Save password');
  expect(await screen.findByRole('dialog', { name: 'Sign in again first' })).toBeTruthy();
});

it('opens the form after signing in again, and only then', async () => {
  await open(START, { password: '1' });
  expect(field()).toBeTruthy();
  cleanup();
  await open({ ...START, fresh: false }, { password: '1' });
  expect(screen.queryByRole('dialog')).toBeNull();
});

it.each(['Escape', 'Cancel', 'Save password'])(
  'gives the focus to its button when the form that opened by itself ends with %s',
  async (way) => {
    vi.mocked(putMyPassword).mockResolvedValue({ ok: true, data: ON });
    await open(ON, { password: '1' });
    await userEvent.type(field(), TYPED);
    await (way === 'Escape' ? userEvent.keyboard('{Escape}') : click(way));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Change password' }));
  },
);

it.each([true, false])(
  'leaves an address that does not open it again, signed in just now: %s',
  async (fresh) => {
    window.history.replaceState(null, '', `${PATH}?password=1`);
    await open({ ...START, fresh }, { password: '1' });
    expect(window.location.pathname + window.location.search).toBe(PATH);
    expect(screen.queryByRole('dialog') !== null).toBe(fresh);
  },
);

it('turns two-step sign-in off after one question', async () => {
  vi.mocked(deleteMyTwoStep).mockResolvedValue({ ok: true, data: START });
  await open(ON);
  expect(screen.getByText('On')).toBeTruthy();
  await click('Turn off');
  expect(deleteMyTwoStep).not.toHaveBeenCalled();
  const asked = within(screen.getByRole('alertdialog'));
  await userEvent.click(asked.getByRole('button', { name: 'Turn off' }));
  await waitFor(() => expect(screen.getByText('Two-step sign-in is off.')).toBeTruthy());
  expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Turn on' }));
});

it('offers nothing that someone else decides', async () => {
  await open({
    password: { set: true, canChange: false },
    twoStep: { on: true, canTurnOn: false, canTurnOff: false },
    fresh: true,
  });
  for (const name of ['Change password', 'Turn on', 'Turn off']) {
    expect(screen.queryByRole('button', { name })).toBeNull();
  }
});

it('drops the row once an authenticator is off where the install asks nobody for one', async () => {
  const none: MySignIn = { password: ON.password, fresh: true };
  vi.mocked(deleteMyTwoStep).mockResolvedValue({ ok: true, data: none });
  const twoStep = { on: true, canTurnOn: false, canTurnOff: true, asked: false } as const;
  await open({ ...ON, twoStep });
  expect(screen.getByText('Set up, but not asked for')).toBeTruthy();
  expect(screen.queryByText('On')).toBeNull();
  await click('Turn off');
  const asked = within(screen.getByRole('alertdialog'));
  await userEvent.click(asked.getByRole('button', { name: 'Turn off' }));
  const said = await screen.findByText('Two-step sign-in is off.');
  expect(screen.queryByRole('button', { name: /Turn o/ })).toBeNull();
  // Its button went with the row, so the focus is on what was said.
  expect(document.activeElement?.contains(said)).toBe(true);
  expect(document.activeElement).not.toBe(document.body);
  cleanup();
  await open(none);
  expect(screen.getByRole('button', { name: 'Change password' })).toBeTruthy();
  expect(screen.queryByText('Two-step sign-in')).toBeNull();
  expect(screen.queryByRole('button', { name: /Turn o/ })).toBeNull();
});

it('does not say "off" of what it cannot know', async () => {
  await open({
    password: { set: null, canChange: false },
    twoStep: { on: null, canTurnOn: false, canTurnOff: false },
    fresh: true,
  });
  expect(screen.getAllByText('Managed where you sign in')).toHaveLength(2);
  expect(screen.queryByText('Not set')).toBeNull();
  expect(screen.queryByText('Off')).toBeNull();
});

it('offers a retry when it could not be read', async () => {
  vi.mocked(readMySignIn).mockResolvedValue(refused('internal'));
  renderInTheme(await AccountPage({ searchParams: Promise.resolve({}) }));
  expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
  expect(screen.queryByText('Two-step sign-in')).toBeNull();
});

it('goes on saying that the password is saved when it cannot be read again after that', async () => {
  vi.mocked(putMyPassword).mockResolvedValue({ ok: true, data: ON });
  vi.mocked(readMySignIn).mockResolvedValue({ ok: true, data: START });
  const props = { searchParams: Promise.resolve({}) };
  const { rerender } = renderInTheme(await AccountPage(props));
  await click('Create password');
  await userEvent.type(field(), TYPED);
  await click('Save password');
  await screen.findByText('Your password is saved.');

  vi.mocked(readMySignIn).mockResolvedValue(refused('auth_unavailable', 503));
  rerender(await AccountPage(props));

  expect(screen.getByText('Your password is saved.')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Change password' })).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();

  vi.mocked(readMySignIn).mockResolvedValue(refused('unauthenticated', 401));
  rerender(await AccountPage(props));
  expect(screen.queryByText('Your password is saved.')).toBeNull();
});

it('lists the LMSs of the account, for someone who has more than this one', async () => {
  const pine = { name: 'Pine School', address: null, logo: null, role: 'Admin', runs: true };
  vi.mocked(loadLmsRows).mockResolvedValue([
    { ...pine, id: 'pine', open: true },
    { ...pine, id: 'elm', name: 'Elm Studio', open: false },
  ]);
  await open(ON);
  const mine = within(screen.getByRole('region', { name: 'My LMSs' }));
  expect(mine.getAllByRole('link')).toHaveLength(2);
  cleanup();
  vi.mocked(loadLmsRows).mockResolvedValue(undefined);
  await open(ON);
  expect(screen.queryByRole('region', { name: 'My LMSs' })).toBeNull();
});

it('comes back to this page from every way to sign in', () => {
  const to = addressesOf('/auth/sign-in', PATH);
  const read = (address: string) => Object.fromEntries(new URL(address, 'http://x').searchParams);
  expect(read(to.again)).toEqual({ again: '1', returnTo: PATH });
  expect(read(to.passwordAgain)).toEqual({ again: '1', returnTo: `${PATH}?password=1` });
  expect(read(to.turnOn)).toEqual({ setup: 'two-step', returnTo: PATH });
});

it('shows that Google opens the account, and ends that after a question', async () => {
  await open(START);
  expect(screen.queryByText('Google')).toBeNull();
  cleanup();
  await open({ ...START, google: { since: '2026-01-05T10:00:00.000Z' } });
  expect(screen.getByText('Connected')).toBeTruthy();

  vi.mocked(deleteMyGoogle).mockResolvedValueOnce(refused('internal'));
  await click('Disconnect Google');
  expect(
    await screen.findByText(/“Continue with Google” reconnects your Google account/),
  ).toBeTruthy();
  await click('Disconnect');
  await waitFor(() => expect(screen.getByText(/did not work this time/)).toBeTruthy());

  vi.mocked(deleteMyGoogle).mockResolvedValueOnce({ ok: true, data: START });
  await click('Disconnect Google');
  await click('Disconnect');
  await waitFor(() => expect(screen.getByText('Not connected')).toBeTruthy());
  expect(document.activeElement).toBe(screen.getByText('Not connected'));
  expect(screen.queryByRole('button', { name: 'Disconnect Google' })).toBeNull();
});

it.each([
  ['the call never came back', () => Promise.reject(new Error('lost'))],
  ['the LMS gave no answer', () => Promise.resolve(LOST)],
])('does not say that Google is still connected when %s', async (_how, comes) => {
  await open({ ...START, google: { since: '2026-01-05T10:00:00.000Z' } });
  vi.mocked(deleteMyGoogle).mockImplementationOnce(comes);
  await click('Disconnect Google');
  await click('Disconnect');
  expect(
    await screen.findByText(/could not confirm whether Google was disconnected/i),
  ).toBeTruthy();
  expect(screen.queryByText(/did not work/)).toBeNull();
  expect(screen.getByRole('button', { name: 'Disconnect Google' })).toBeTruthy();
});

it('still says that Google is disconnected, with the focus, once the page was read again', async () => {
  const { rerender } = await open({ ...START, google: { since: '2026-01-05T10:00:00.000Z' } });
  vi.mocked(deleteMyGoogle).mockResolvedValueOnce({ ok: true, data: START });
  await click('Disconnect Google');
  await click('Disconnect');
  const said = await screen.findByText('Not connected');
  vi.mocked(readMySignIn).mockResolvedValue({ ok: true, data: START });
  rerender(await AccountPage({ searchParams: Promise.resolve({}) }));
  expect(screen.getByText('Not connected')).toBe(said);
  expect(document.activeElement).toBe(said);
});

it('says an unanswered Google disconnect is uncertain and refreshes on leave', async () => {
  const { unmount } = await open({ ...START, google: { since: '2026-01-05T10:00:00.000Z' } });
  vi.mocked(deleteMyGoogle).mockResolvedValueOnce(LOST);
  await click('Disconnect Google');
  await click('Disconnect');
  expect(
    await screen.findByText(/could not confirm whether Google was disconnected/i),
  ).toBeTruthy();
  expect(navigation.refresh).not.toHaveBeenCalled();
  unmount();
  expect(navigation.refresh).toHaveBeenCalledTimes(1);
});

it('keeps an uncertain Google status after cancelling a retry', async () => {
  await open({ ...START, google: { since: '2026-01-05T10:00:00.000Z' } });
  vi.mocked(deleteMyGoogle)
    .mockResolvedValueOnce(LOST)
    .mockResolvedValueOnce({ ok: true, data: START });
  const retry = screen.getByRole('button', { name: 'Disconnect Google' });

  await click('Disconnect Google');
  await click('Disconnect');
  const words = /could not confirm whether Google was disconnected/i;
  await screen.findByText(words);

  await click('Disconnect Google');
  await click('Cancel');
  expect(screen.getByText(words)).toBeTruthy();
  expect(screen.queryByText('Connected')).toBeNull();
  expect(deleteMyGoogle).toHaveBeenCalledTimes(1);
  await waitFor(() => expect(document.activeElement).toBe(retry));

  await click('Disconnect Google');
  await click('Disconnect');
  const confirmed = await screen.findByText('Not connected');
  expect(document.activeElement).toBe(confirmed);
  expect(deleteMyGoogle).toHaveBeenCalledTimes(2);
});

it('discards an open confirmation when the server shows a new Google link', async () => {
  const { rerender } = await open({ ...START, google: { since: '2026-01-05T10:00:00.000Z' } });
  await click('Disconnect Google');
  expect(await screen.findByRole('alertdialog')).toBeTruthy();

  vi.mocked(readMySignIn).mockResolvedValue({
    ok: true,
    data: { ...START, google: { since: '2026-01-06T10:00:00.000Z' } },
  });
  rerender(await AccountPage({ searchParams: Promise.resolve({}) }));
  await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
  expect(deleteMyGoogle).not.toHaveBeenCalled();
  expect(screen.getByText('Connected')).toBeTruthy();
  await click('Disconnect Google');
  expect(await screen.findByRole('alertdialog')).toBeTruthy();
});

it('ignores a disconnect reply for a link replaced while the request was pending', async () => {
  const { rerender } = await open({ ...START, google: { since: '2026-01-05T10:00:00.000Z' } });
  let answer!: (result: Awaited<ReturnType<typeof deleteMyGoogle>>) => void;
  vi.mocked(deleteMyGoogle).mockReturnValueOnce(
    new Promise((resolve) => {
      answer = resolve;
    }),
  );
  await click('Disconnect Google');
  await click('Disconnect');

  vi.mocked(readMySignIn).mockResolvedValue({
    ok: true,
    data: { ...START, google: { since: '2026-01-06T10:00:00.000Z' } },
  });
  rerender(await AccountPage({ searchParams: Promise.resolve({}) }));
  await act(async () => answer({ ok: true, data: START }));

  expect(screen.getByText('Connected')).toBeTruthy();
  expect(screen.queryByText('Not connected')).toBeNull();
  expect(navigation.refresh).not.toHaveBeenCalled();
});

it('disconnects a replacement link while the first request is still pending', async () => {
  const old = '2026-01-05T10:00:00.000Z';
  const current = '2026-01-06T10:00:00.000Z';
  const { rerender } = await open({ ...START, google: { since: old } });
  let finish!: () => void;
  vi.mocked(deleteMyGoogle)
    .mockReturnValueOnce(
      new Promise((resolve) => {
        finish = () => resolve(LOST);
      }),
    )
    .mockResolvedValueOnce({ ok: true, data: START });
  await click('Disconnect Google');
  await click('Disconnect');
  vi.mocked(readMySignIn).mockResolvedValue({
    ok: true,
    data: { ...START, google: { since: current } },
  });
  rerender(await AccountPage({ searchParams: Promise.resolve({}) }));
  await click('Disconnect Google');
  await click('Disconnect');
  await act(async () => finish());
  expect(deleteMyGoogle).toHaveBeenCalledTimes(2);
  expect(deleteMyGoogle).toHaveBeenNthCalledWith(1, old);
  expect(deleteMyGoogle).toHaveBeenNthCalledWith(2, current);
  expect(screen.getByText('Not connected')).toBeTruthy();
});

it('offers to disconnect a new Google link after the previous one was disconnected', async () => {
  const { rerender } = await open({ ...START, google: { since: '2026-01-05T10:00:00.000Z' } });
  vi.mocked(deleteMyGoogle).mockResolvedValueOnce({ ok: true, data: START });
  await click('Disconnect Google');
  await click('Disconnect');
  await screen.findByText('Not connected');
  vi.mocked(readMySignIn).mockResolvedValue({
    ok: true,
    data: { ...START, google: { since: '2026-01-06T10:00:00.000Z' } },
  });
  rerender(await AccountPage({ searchParams: Promise.resolve({}) }));
  expect(screen.getByText('Connected')).toBeTruthy();
  await click('Disconnect Google');
  expect(await screen.findByRole('alertdialog')).toBeTruthy();
});

it('shows what is so by now when the page is read again after a change without an answer', async () => {
  vi.mocked(putMyPassword).mockResolvedValue(LOST);
  const { rerender } = await open(START);
  await click('Create password');
  await userEvent.type(field(), TYPED);
  await click('Save password');
  await screen.findAllByRole('alert');
  await click('Cancel');
  vi.mocked(readMySignIn).mockResolvedValue({ ok: true, data: ON });
  rerender(await AccountPage({ searchParams: Promise.resolve({}) }));
  expect(screen.getByRole('button', { name: 'Change password' })).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Turn off' })).toBeTruthy();
});
