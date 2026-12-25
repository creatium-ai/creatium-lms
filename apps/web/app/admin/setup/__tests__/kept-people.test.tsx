import { act, cleanup, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { finishSetup, inviteTeamAction, type TeamResult } from '../actions';
import { COMPANY, DONE, followHistory, heading, openWizard, press, reload } from './kit';

vi.mock('../../_ui/double-tap', () => ({ DOUBLE_TAP_MS: 0 }));
vi.mock('next/navigation', async () => (await import('./navigation')).navigationMock);
vi.mock('../actions', () => ({
  saveSetup: vi.fn(),
  finishSetup: vi.fn(),
  addSampleAction: vi.fn(),
  inviteTeamAction: vi.fn(),
}));
vi.mock('../../(shell)/brand/_screen/actions', () => ({}));

const SENT: TeamResult = {
  kind: 'sent',
  makesAccounts: true,
  results: [{ email: 'jo@example.org', outcome: 'invited', mail: 'sent' }],
};
const field = () => screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Emails' });
const typed = () => [
  ...[...screen.getByRole('list', { name: 'Emails' }).children].map((one) => one.textContent),
  field().value,
];
const type = (text: string) => userEvent.type(field(), text);
const inTab = () => Object.values({ ...sessionStorage }).join();

beforeEach(() => {
  vi.resetAllMocks();
  followHistory();
  vi.mocked(finishSetup).mockResolvedValue({ kind: 'saved', setup: DONE });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('keeps the emails when the person goes back a step and comes on again', async () => {
  openWizard('people');
  await type('jo@example.org,not-one,');
  press('Back');
  expect(heading().textContent).toBe('Start with a course');
  act(() => history.replaceState(null, '', '/admin/setup?step=people'));
  expect(typed()).toEqual(['jo@example.org', 'not-one', '']);
});

it('keeps them through a reload, also the one still being typed', async () => {
  openWizard('people');
  await type('jo@example.org,kim@exam');
  reload();
  expect(typed()).toEqual(['jo@example.org', 'kim@exam']);
  await type('ple.org,');
  reload();
  expect(typed()).toEqual(['jo@example.org', 'kim@example.org', '']);
});

it('keeps none that was taken out', async () => {
  openWizard('people');
  await type('jo@example.org,');
  press('Remove jo@example.org');
  reload();
  expect(typed()).toEqual(['']);
  expect(inTab()).toBe('');
});

it('keeps them when sending failed, and no longer once they are sent', async () => {
  vi.mocked(inviteTeamAction).mockRejectedValueOnce(new Error('offline'));
  openWizard('people');
  await type('jo@example.org,');
  press('Send invites');
  await waitFor(() => expect(screen.getByRole('alert').textContent).not.toBe(''));
  reload();
  expect(typed()).toEqual(['jo@example.org', '']);

  vi.mocked(inviteTeamAction).mockResolvedValueOnce(SENT);
  press('Send invites');
  await waitFor(() => expect(heading().textContent).toBe('Your LMS is ready'));
  expect(inviteTeamAction).toHaveBeenCalledTimes(2);
  expect(inTab()).toBe('');
});

it.each([
  ['another person', `${COMPANY}:lee`],
  ['another company', '0b8f6a0e-6a55-4d0e-9d55-0d0f5f8f6a01:ria'],
])('shows %s in the same tab nothing, and clears it', async (_who, owner) => {
  openWizard('people');
  await type('jo@example.org,');
  expect(inTab()).toContain('jo@example.org');
  reload({ owner });
  expect(typed()).toEqual(['']);
  expect(inTab()).toBe('');
});

it('works as before in a browser that lets nothing be kept', async () => {
  const refuse = (): never => {
    throw new DOMException('The operation is insecure.', 'SecurityError');
  };
  vi.stubGlobal('sessionStorage', { getItem: refuse, setItem: refuse, removeItem: refuse });
  openWizard('people');
  await type('jo@example.org,');
  expect(typed()).toEqual(['jo@example.org', '']);
});
