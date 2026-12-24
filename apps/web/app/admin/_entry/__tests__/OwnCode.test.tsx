import { cleanup, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { personWith } from '../../../../test/me';
import { resetNavigation } from '../../../../test/next-navigation';
import { renderInTheme } from '../../../../test/render';
import { loadMe } from '../../../_api/me';
import { putMyTwoStep, readMySignIn } from '../../../_api/my-sign-in';
import { stateScreen } from '../state-screen';

vi.mock(
  'next/navigation',
  async () => (await import('../../../../test/next-navigation')).navigationMock,
);
vi.mock('../../../_api/me', () => ({ loadMe: vi.fn() }));
vi.mock('../../../_api/my-sign-in', () => ({ readMySignIn: vi.fn(), putMyTwoStep: vi.fn() }));
vi.mock('../../../_lms/LmsTab', () => ({ LmsTab: () => null }));

type Step = 'set_up' | 'use' | undefined;
const signIn = (forAdmin: Step) => ({
  password: { set: true, canChange: true },
  twoStep: { on: forAdmin === 'use', canTurnOn: false, canTurnOff: false, forAdmin },
  fresh: true,
});
const show = async (step: Step) => {
  vi.mocked(readMySignIn).mockResolvedValue({ ok: true, data: signIn(step) } as never);
  renderInTheme(await stateScreen({ kind: 'admin_needs_code', requestId: null }));
};

beforeEach(() => {
  resetNavigation('/admin/two-step');
  vi.mocked(loadMe).mockResolvedValue({ kind: 'ok', me: personWith() });
});
afterEach(cleanup);

it('sends an admin without a code to set one up, and back here', async () => {
  await show('set_up');
  const button = screen.getByRole<HTMLButtonElement>('button', { name: 'Set up a one-time code' });
  const sent = Object.fromEntries(new FormData(button.form as HTMLFormElement));
  expect(sent).toEqual({ setup: 'two-step', returnTo: '/admin/two-step' });
});

it('turns on the code they have, and says so when that fails', async () => {
  vi.mocked(putMyTwoStep).mockResolvedValue({ ok: false } as never);
  await show('use');
  await userEvent.click(screen.getByRole('button', { name: 'Turn on and sign in' }));
  expect(putMyTwoStep).toHaveBeenCalledOnce();
  await waitFor(() => expect(screen.getByRole('status').textContent).toContain('did not work'));
});

it('keeps the usual words where someone else has to turn it on', async () => {
  await show(undefined);
  expect(screen.getByRole('main').textContent).toContain('Ask whoever runs sign-in here');
});
