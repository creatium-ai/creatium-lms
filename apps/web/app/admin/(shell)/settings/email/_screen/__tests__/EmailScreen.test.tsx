import type { MailSettings } from '@open-lms/contracts';
import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../../../../test/render';
import { UNSURE_MESSAGE } from '../../../../../_ui/state-copy';
import { mailAction } from '../actions';
import { EmailScreen } from '../EmailScreen';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock('../actions', () => ({ mailAction: vi.fn() }));
vi.mock('../../_course-emails/actions', () => ({ changeCourseEmailsAction: vi.fn() }));
vi.mock('../../_reminders/actions', () => ({ changeRemindersAction: vi.fn() }));
const action = vi.mocked(mailAction);
const email = 'courses@example.org';
const fields = {
  host: 'smtp.gmail.com',
  port: 465,
  secure: true,
  username: email,
  fromName: 'Courses',
  fromAddress: email,
};
const saved = (changes = {}): MailSettings => ({
  source: 'saved',
  settings: { ...fields, hasPassword: true, ...changes },
});
const NOTHING = { enabled: false, problem: null, notSent: 0, unsure: 0 };
const show = (settings: MailSettings | null = { source: 'none' }) =>
  renderInTheme(
    <EmailScreen
      settings={settings}
      courseEmails={NOTHING}
      reminders={{
        ...NOTHING,
        managers: false,
        completions: false,
        daysBefore: [7, 1],
        daysAfter: [1, 7],
      }}
    />,
  );
const pick = (name: string) => userEvent.click(screen.getByRole('radio', { name }));
const field = (label: string) => screen.getByLabelText<HTMLInputElement>(label);
const type = (label: string, value: string) =>
  fireEvent.change(field(label), { target: { value } });
const press = (name: string) => userEvent.click(screen.getByRole('button', { name }));
const testEmail = 'Send me a test email';
const google = 'Google Workspace or Gmail';
const microsoft = 'Microsoft 365';
const other = 'Another provider';

beforeEach(() => {
  action.mockReset();
});
afterEach(cleanup);

describe('setting up email', () => {
  it('starts with the choice of provider, and has nothing to remove', () => {
    show();
    expect(screen.getByRole('radiogroup', { name: 'Who sends your email?' })).toBeTruthy();
    expect(screen.getAllByRole('radio').map((item) => item.textContent)).toEqual([
      google,
      microsoft,
      other,
    ]);
    expect(screen.queryByRole('button', { name: 'Remove' })).toBeNull();
  });

  it.each([
    [google, 'smtp.gmail.com', 465, true, /Google Account/],
    [microsoft, 'smtp.office365.com', 587, false, /Authenticated SMTP/],
  ] as const)(
    'fills in the server for %s and tests without saving',
    async (provider, host, port, secure, hint) => {
      action.mockResolvedValue({ kind: 'tested', result: 'ok' });
      show();
      await pick(provider);
      expect(screen.queryByLabelText('Server')).toBeNull();
      expect(screen.queryByLabelText('Port')).toBeNull();
      expect(screen.getByText(hint)).toBeTruthy();
      expect(field('App password').type).toBe('password');
      expect(field('App password').autocomplete).toBe('off');
      type('Email address', email);
      expect(field('Sender address').value).toBe(email);
      type('App password', 'for the test');
      type('Sender name', 'Courses');
      await press(testEmail);
      expect(action).toHaveBeenCalledWith({
        do: 'test',
        savedAt: 'none',
        body: { ...fields, host, port, secure, password: 'for the test' },
      });
      expect(screen.getByRole('status').textContent).toMatch(/sent/i);
      expect(screen.queryByRole('button', { name: 'Remove' })).toBeNull();
    },
  );

  it('asks for an address, even with a valid sender address', async () => {
    show();
    await pick(microsoft);
    type('Email address', 'someone');
    type('Sender address', email);
    type('App password', 'for the test');
    await press(testEmail);
    expect(field('Email address').getAttribute('aria-invalid')).toBe('true');
    expect(action).not.toHaveBeenCalled();
  });

  it('forgets a password when switching provider, and allows a different sender', async () => {
    action.mockResolvedValue({
      kind: 'saved',
      settings: saved({ host: 'smtp.example.org', username: 'teacher' }),
    });
    show();
    await pick(google);
    type('App password', 'first');
    await pick(other);
    expect(field('Password').value).toBe('');
    type('Server', 'smtp.example.org');
    type('Port', '465');
    type('User name', 'teacher');
    type('Password', 'replacement');
    type('Sender name', 'Courses');
    type('Sender address', email);
    await press('Save');
    expect(action).toHaveBeenCalledWith({
      do: 'save',
      savedAt: 'none',
      body: { ...fields, host: 'smtp.example.org', username: 'teacher', password: 'replacement' },
    });
    expect(field('Password').value).toBe('');
    expect(document.body.innerHTML).not.toContain('replacement');
    expect(screen.getByRole('status').textContent).toMatch(/saved/i);
  });
});

it.each([
  [
    google,
    {
      'Email address': 'you@company.com',
      'App password': 'Your app password',
      'Sender name': 'Your company',
      'Sender address': 'you@company.com',
    },
  ],
  [
    other,
    {
      Server: 'smtp.company.com',
      Port: '587',
      'User name': 'you@company.com',
      Password: 'Your password',
      'Sender name': 'Your company',
      'Sender address': 'you@company.com',
    },
  ],
])('shows an example in every box for %s, and never sends one', async (provider, examples) => {
  action.mockResolvedValue({ kind: 'invalid', fields: ['fromAddress'] });
  show();
  await pick(provider);
  const boxes = [...document.querySelectorAll('input:not([type="radio"])')];
  expect(boxes).toHaveLength(Object.keys(examples).length);
  for (const [label, example] of Object.entries(examples)) {
    expect(field(label).placeholder).toBe(example);
    expect(field(label).value).toBe(label === 'Port' ? '587' : '');
  }
  await press('Save');
  expect(action).not.toHaveBeenCalledWith(
    expect.objectContaining({ body: expect.objectContaining({ username: 'you@company.com' }) }),
  );
});

describe('a server with or without a login', () => {
  it.each([
    ['Password', 'User name'],
    ['User name', 'Password'],
  ])('marks the missing field when only %s is entered', async (filled, missing) => {
    action.mockResolvedValue({ kind: 'invalid', fields: ['password'] });
    show();
    await pick(other);
    type(filled, 'someone');
    await press('Save');
    expect(field(missing).getAttribute('aria-invalid')).toBe('true');
    expect(field(filled).getAttribute('aria-invalid')).toBeNull();
    expect(action).not.toHaveBeenCalled();
  });

  it('explains how to use a server without a login and submits neither credential', async () => {
    action.mockResolvedValue({ kind: 'tested', result: 'ok' });
    show();
    await pick(other);
    expect(screen.getByText(/leave both user name and password blank/i)).toBeTruthy();
    type('Server', 'relay.example.org');
    type('Sender address', email);
    await press(testEmail);
    expect(action).toHaveBeenCalledWith({
      do: 'test',
      savedAt: 'none',
      body: {
        host: 'relay.example.org',
        port: 587,
        secure: false,
        username: '',
        fromName: '',
        fromAddress: email,
      },
    });
  });

  it('explains how to stop using a saved login', async () => {
    show(saved({ host: 'relay.example.org' }));
    type('User name', '');
    await press('Save');
    expect(screen.getByText(/remove the saved email settings first/i)).toBeTruthy();
    expect(screen.queryByText(/enter the password/i)).toBeNull();
    expect(action).not.toHaveBeenCalled();
  });
});

describe('a saved account', () => {
  it('retains an empty password only for the saved server and user', async () => {
    action.mockResolvedValue({ kind: 'tested', result: 'ok' });
    show(saved());
    expect(screen.getByRole('radio', { name: google }).getAttribute('aria-checked')).toBe('true');
    expect(field('App password').value).toBe('');
    expect(screen.getByText(/leave blank/i)).toBeTruthy();
    await press(testEmail);
    expect(action).toHaveBeenCalledWith({ do: 'test', body: fields });
    type('Email address', 'new@example.org');
    expect(screen.queryByText(/leave blank/i)).toBeNull();
    await press('Save');
    expect(field('App password').getAttribute('aria-invalid')).toBe('true');
    expect(action).toHaveBeenCalledTimes(1);
  });

  it('keeps a saved custom connection and asks for a password if the server changes', async () => {
    const custom = { host: 'smtp.example.org', port: 2525, secure: true };
    action.mockResolvedValue({ kind: 'tested', result: 'ok' });
    show(saved(custom));
    await press(testEmail);
    expect(action).toHaveBeenCalledWith({ do: 'test', body: { ...fields, ...custom } });
    type('Server', 'new.example.org');
    await press(testEmail);
    expect(action).toHaveBeenCalledTimes(1);
    expect(field('Password').getAttribute('aria-invalid')).toBe('true');
  });

  it('only removes saved settings after confirmation, and says what that does to invites', async () => {
    action.mockResolvedValue({ kind: 'saved', settings: { source: 'none' } });
    show(saved());
    await press('Remove');
    expect(action).not.toHaveBeenCalled();
    expect(screen.getByText(/invite will show a link to pass on/)).toBeTruthy();
    await userEvent.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Remove' }),
    );
    expect(action).toHaveBeenCalledWith({ do: 'remove' });
    expect(await screen.findByText('Removed.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Remove' })).toBeNull();
  });
});

describe('clear feedback', () => {
  it('says at the top that the saved password is lost, and asks for it', async () => {
    const { settings } = saved();
    const lost = { ...settings!, hasPassword: false, passwordLost: true as const };
    show({ source: 'saved', settings: lost });
    expect(screen.getAllByText(/can no longer be read/)).toHaveLength(2);
    expect(screen.queryByText(/Leave blank to keep/)).toBeNull();
    await press('Save');
    expect(action).not.toHaveBeenCalled();
    expect(field('App password').getAttribute('aria-invalid')).toBe('true');
  });

  it('keeps Remove, and only that way out, for an account the install has no key for', async () => {
    action.mockResolvedValue({ kind: 'saved', settings: { source: 'none', needsKey: true } });
    show({ ...saved(), needsKey: true });
    expect(screen.getByText(/whoever runs your server to finish setting it up/)).toBeTruthy();
    await press('Remove');
    await userEvent.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Remove' }),
    );
    expect(
      await screen.findByText(/whoever runs your server to finish setting it up/),
    ).toBeTruthy();
    expect(screen.queryByRole('radio')).toBeNull();
  });

  it('stops offering changes if the server takes over while editing', async () => {
    action.mockResolvedValue({ kind: 'server' });
    show(saved());
    await press('Save');
    expect(screen.getByText(/set up on the server/i)).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('allows just one test in flight and keeps the draft after a failed request', async () => {
    const pending = Promise.withResolvers<never>();
    action.mockReturnValue(pending.promise);
    show(saved());
    type('Sender name', 'Changed');
    await press(testEmail);
    await press(testEmail);
    expect(action).toHaveBeenCalledTimes(1);
    expect(field('Sender name').readOnly).toBe(true);
    pending.reject(new Error('no answer'));
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(field('Sender name').value).toBe('Changed');
    expect(field('Sender name').readOnly).toBe(false);
  });

  it('says that a save may have worked when no answer came, and keeps the password to try again', async () => {
    action.mockRejectedValue(new Error('no answer'));
    show(saved());
    type('App password', 'for the test');
    await press('Save');
    expect((await screen.findByRole('alert')).textContent).toBe(UNSURE_MESSAGE);
    expect(field('App password').value).toBe('for the test');
    await press(testEmail);
    expect((await screen.findByRole('alert')).textContent).toMatch(
      /test email may have been sent\. Check your inbox/,
    );
  });

  it.each([
    ['sign_in_refused', /password/i],
    ['sender_refused', /sender address/i],
    ['unreachable', /server/i],
    ['other', /try again/i],
  ] as const)('gives a next step for %s', async (result, message) => {
    action.mockResolvedValue({ kind: 'tested', result });
    show(saved());
    await press(testEmail);
    expect(screen.getByRole('alert').textContent).toMatch(message);
  });

  it.each([
    ['too_many', /15 minutes/i],
    ['install_key', /whoever runs your server to finish setting it up/],
  ] as const)('explains %s', async (kind, message) => {
    action.mockResolvedValue({ kind });
    show(saved());
    await press(testEmail);
    expect(screen.getByRole('alert').textContent).toMatch(message);
  });

  it.each([
    [{ source: 'server' }, /set up on the server/i],
    [null, /could not be read/i],
    [{ source: 'none', needsKey: true }, /whoever runs your server to finish setting it up/],
  ] as const)('offers no changes when settings are %s', (settings, message) => {
    show(settings);
    expect(screen.getByText(message)).toBeTruthy();
    expect(screen.queryByRole('radio')).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
  });
});
