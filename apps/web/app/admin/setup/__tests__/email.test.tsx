import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { MailSettings } from '@open-lms/contracts';
import { mailAction } from '../../(shell)/settings/email/_screen/actions';
import { button, COMPANY, followHistory, heading, openWizard, press } from './kit';
import { router } from './navigation';

vi.mock('../../_ui/double-tap', () => ({ DOUBLE_TAP_MS: 0 }));
vi.mock('next/navigation', async () => (await import('./navigation')).navigationMock);
vi.mock('../actions', () => ({
  saveSetup: vi.fn(),
  finishSetup: vi.fn(),
  addSampleAction: vi.fn(),
  inviteTeamAction: vi.fn(),
}));
vi.mock('../../(shell)/brand/_screen/actions', () => ({}));
vi.mock('../../(shell)/settings/email/_screen/actions', () => ({ mailAction: vi.fn() }));

const EMAIL = 'Send email from your company';
const PEOPLE = 'Invite your team';
const NONE: MailSettings = { source: 'none' };
const SAVED: MailSettings = {
  source: 'saved',
  settings: {
    host: 'smtp.gmail.com',
    port: 465,
    secure: true,
    username: 'hello@example.org',
    fromName: 'North School',
    fromAddress: 'hello@example.org',
    hasPassword: true,
  },
};
const off = { mail: NONE, mailReady: false };
const type = (name: string, value: string) =>
  fireEvent.change(screen.getByLabelText(name), { target: { value } });
const fill = () => {
  type('Email address', 'hello@example.org');
  type('App password', 'sixteen-letters');
};
const names = () =>
  [...screen.getByRole('list', { name: 'Setup steps' }).children].map(
    (one) => one.querySelector('b')?.textContent,
  );

beforeEach(() => {
  vi.resetAllMocks();
  followHistory();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it('is a step between content and people, and Skip leaves email off', async () => {
  openWizard('content', off);
  expect(names()).toEqual(['Brand', 'Content', 'Email', 'People']);
  press('Skip');
  await waitFor(() => expect(heading().textContent).toBe(EMAIL));
  await waitFor(() => expect(heading()).toBe(document.activeElement));
  press('Skip');
  await waitFor(() => expect(heading().textContent).toBe(PEOPLE));
  expect(mailAction).not.toHaveBeenCalled();
  expect(screen.getByText('You get a link to copy for each person.')).toBeTruthy();
  press('Back');
  await waitFor(() => expect(heading().textContent).toBe(EMAIL));
  press('Back');
  await waitFor(() => expect(heading().textContent).toBe('Start with a course'));
});

it('is not asked where the company cannot set email up', () => {
  openWizard('email');
  expect(heading().textContent).toBe('Make it yours');
  expect(names()).toEqual(['Brand', 'Content', 'People']);
});

it('is never asked for one more LMS, which cannot have an account of its own', async () => {
  openWizard(`content&new=${COMPANY}`, off);
  expect(names()).toEqual(['Company', 'Brand', 'Content', 'People']);
  press('Skip');
  await waitFor(() => expect(heading().textContent).toBe(PEOPLE));
});

it('saves the account as the company, then says that invites are emailed', async () => {
  vi.mocked(mailAction).mockResolvedValue({ kind: 'saved', settings: SAVED });
  openWizard('email', off);
  fill();
  press('Continue');
  await waitFor(() => expect(heading().textContent).toBe(PEOPLE));
  expect(mailAction).toHaveBeenCalledExactlyOnceWith({
    do: 'save',
    savedAt: 'none',
    body: {
      host: 'smtp.gmail.com',
      port: 465,
      secure: true,
      username: 'hello@example.org',
      password: 'sixteen-letters',
      fromName: 'North School',
      fromAddress: 'hello@example.org',
    },
  });
  expect(screen.getByText('They get an email with a link to join.')).toBeTruthy();
  press('Back');
  await waitFor(() => expect(heading().textContent).toBe(EMAIL));
  expect(screen.getByLabelText<HTMLInputElement>('App password').value).toBe('');
  expect(screen.getByText(/Leave blank to keep the saved password/)).toBeTruthy();
});

it('stays here, with what was typed, when it cannot be saved', async () => {
  vi.mocked(mailAction).mockResolvedValue({ kind: 'install_key' });
  openWizard('email', off);
  press('Continue');
  expect(screen.getByText('Check the fields marked above.')).toBeTruthy();
  expect(mailAction).not.toHaveBeenCalled();
  fill();
  press('Continue');
  expect(await screen.findByText(/whoever runs your server to finish setting it up/)).toBeTruthy();
  expect(heading().textContent).toBe(EMAIL);
  expect(screen.getByLabelText<HTMLInputElement>('App password').value).toBe('sixteen-letters');
  expect(button('Skip').disabled).toBe(false);
});

it('does not read setup again when the step is left after no answer', async () => {
  vi.mocked(mailAction).mockResolvedValue({ kind: 'unreachable' });
  openWizard('email', off);
  fill();
  press('Continue');
  await screen.findByRole('alert');
  press('Skip');
  await waitFor(() => expect(heading().textContent).toBe(PEOPLE));
  expect(router.refresh).not.toHaveBeenCalled();
});

it('takes the settings a colleague saved meanwhile, and stays to say so', async () => {
  vi.mocked(mailAction).mockResolvedValue({ kind: 'changed_meanwhile', now: SAVED });
  openWizard('email', off);
  type('Email address', 'mine@example.org');
  type('App password', 'sixteen-letters');
  press('Continue');
  expect(await screen.findByText(/nothing was saved/)).toBeTruthy();
  expect(screen.getByText(/hello@example\.org at smtp\.gmail\.com/)).toBeTruthy();
  expect(heading().textContent).toBe(EMAIL);
  expect(screen.getByLabelText<HTMLInputElement>('Email address').value).toBe('mine@example.org');
});

it('sends a test without saving or going on', async () => {
  vi.mocked(mailAction).mockResolvedValue({ kind: 'tested', result: 'ok' });
  openWizard('email', off);
  fill();
  press('Send me a test email');
  expect(await screen.findByText('Test email sent. Check your inbox.')).toBeTruthy();
  expect(vi.mocked(mailAction).mock.calls[0]?.[0].do).toBe('test');
  expect(heading().textContent).toBe(EMAIL);
});

it('keeps the sender folded until it has to be seen', () => {
  openWizard('email', off);
  const row = () => screen.getByRole('button', { name: /Change sender/ });
  expect(row().getAttribute('aria-expanded')).toBe('false');
  expect(row().textContent).toContain('North School');
  fireEvent.click(screen.getByRole('radio', { name: 'Another provider' }));
  expect(row().getAttribute('aria-expanded')).toBe('true');
  expect(screen.getByRole('textbox', { name: 'Sender address' })).toBeTruthy();
});

it('opens the sender when what is in it is wrong', async () => {
  vi.mocked(mailAction).mockResolvedValue({ kind: 'invalid', fields: ['fromAddress'] });
  openWizard('email', off);
  fill();
  press('Continue');
  const address = await screen.findByRole('textbox', { name: 'Sender address' });
  expect(address.getAttribute('aria-invalid')).toBe('true');
});
