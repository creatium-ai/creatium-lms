import type { MailSettings } from '@open-lms/contracts';
import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderInTheme } from '../../../../../../../test/render';
import { mailAction } from '../actions';
import { EmailScreen } from '../EmailScreen';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock('../actions', () => ({ mailAction: vi.fn() }));
vi.mock('../../_course-emails/actions', () => ({ changeCourseEmailsAction: vi.fn() }));
const action = vi.mocked(mailAction);

const OPENED = '2026-05-04T09:00:00.000Z';
const LATER = '2026-05-04T09:05:00.000Z';
const account = {
  host: 'smtp.gmail.com',
  port: 465,
  secure: true,
  username: 'courses@example.org',
};
const fields = { ...account, fromName: 'Courses', fromAddress: 'courses@example.org' };
const saved = (changes = {}, savedAt = LATER): MailSettings => ({
  source: 'saved',
  settings: { ...fields, hasPassword: true, savedAt, ...changes },
});
const MICROSOFT = {
  host: 'smtp.office365.com',
  port: 587,
  secure: false,
  username: 'theirs@example.org',
};

const show = (settings = saved({}, OPENED)) =>
  renderInTheme(<EmailScreen settings={settings} courseEmails={null} reminders={null} />);
const field = (label: string) => screen.getByLabelText<HTMLInputElement>(label);
const type = (label: string, value: string) =>
  fireEvent.change(field(label), { target: { value } });
const press = (name: string) => userEvent.click(screen.getByRole('button', { name }));
const isChosen = (provider: RegExp) =>
  screen.getByRole('radio', { name: provider }).getAttribute('aria-checked');
const refusedOnce = (now: MailSettings | null) =>
  action.mockResolvedValueOnce({ kind: 'changed_meanwhile', now });
const warning = async () => (await screen.findByRole('alert')).textContent;
const sent = (nth: number) => action.mock.calls[nth]?.[0];

beforeEach(() => {
  action.mockReset();
  action.mockResolvedValue({ kind: 'saved', settings: saved() });
});
afterEach(cleanup);

describe('settings that were changed since the page was opened', () => {
  it('sends when the settings on screen were saved, and after a save the new time', async () => {
    show();
    await press('Save');
    await press('Save');
    expect(sent(0)).toEqual({ do: 'save', body: fields, savedAt: OPENED });
    expect(sent(1)).toEqual({ do: 'save', body: fields, savedAt: LATER });
  });

  it('keeps what was typed beside what is new, and saving again is the decision', async () => {
    refusedOnce(saved({ fromAddress: 'new@example.org' }));
    show();
    type('Sender name', 'Mine');
    await press('Save');
    const said = await warning();
    expect(said).toContain('changed since you opened them, so nothing was saved');
    expect(said).not.toContain('is now');
    expect(field('Sender name').value).toBe('Mine');
    expect(field('Sender address').value).toBe('new@example.org');
    await press('Save');
    const both = { ...fields, fromName: 'Mine', fromAddress: 'new@example.org' };
    expect(sent(1)).toEqual({ do: 'save', body: both, savedAt: LATER });
  });

  it('names what is there now when both changed the same', async () => {
    refusedOnce(saved({ fromName: 'Theirs' }));
    show();
    type('Sender name', 'Mine');
    await press('Save');
    const said = await warning();
    expect(said).toContain('Sender name is now “Theirs”.');
    expect(said).not.toContain('other changes');
    expect(field('Sender name').value).toBe('Mine');
  });

  it('says that there are more changes than the one both made', async () => {
    refusedOnce(saved({ fromName: 'Theirs', fromAddress: 'new@example.org' }));
    show();
    type('Sender name', 'Mine');
    await press('Save');
    expect(await warning()).toContain('The other changes are in the form too.');
    expect(field('Sender address').value).toBe('new@example.org');
  });

  it('shows the account that is there now, with its provider, when nobody typed one', async () => {
    refusedOnce(saved(MICROSOFT));
    show();
    type('Sender name', 'Mine');
    await press('Save');
    await warning();
    expect(isChosen(/^Microsoft 365$/)).toBe('true');
    expect(field('Email address').value).toBe('theirs@example.org');
  });

  it.each<[string, MailSettings]>([
    ['changed the rest', saved({ fromName: 'Theirs' })],
    ['removed them', { source: 'none' }],
  ])('keeps the provider chosen here for the account typed, when someone %s', async (_, now) => {
    refusedOnce(now);
    show();
    await userEvent.click(screen.getByRole('radio', { name: /^Microsoft 365$/ }));
    type('Email address', 'mine@example.org');
    type('App password', 'for mine');
    await press('Save');
    await warning();
    expect(isChosen(/^Microsoft 365$/)).toBe('true');
    expect(field('Email address').value).toBe('mine@example.org');
    await press('Save');
    const { host, port, secure } = MICROSOFT;
    expect(sent(1)).toMatchObject({ body: { host, port, secure, password: 'for mine' } });
  });

  it('never takes a password typed for one server to another', async () => {
    refusedOnce(saved(MICROSOFT));
    show();
    type('App password', 'for mine');
    await press('Save');
    const said = await warning();
    expect(said).toContain('Account is now theirs@example.org at smtp.office365.com, port 587.');
    expect(said).toContain('Your password would replace the saved one.');
    expect(said).not.toContain('for mine');
    // The provider chosen here, not the saved one: the account typed is for it.
    expect(isChosen(/Google/)).toBe('true');
    await press('Save');
    expect(sent(1)).toEqual({
      do: 'save',
      body: { ...fields, password: 'for mine' },
      savedAt: LATER,
    });
  });

  it('asks for the password again when the account now is another than the one typed', async () => {
    refusedOnce(saved(MICROSOFT));
    show();
    type('Email address', 'mine@example.org');
    type('App password', 'for mine');
    await press('Save');
    await warning();
    type('App password', '');
    await press('Save');
    expect(field('App password').getAttribute('aria-invalid')).toBe('true');
    expect(action).toHaveBeenCalledTimes(1);
  });

  it('says that they were removed, and keeps the form to set them up again', async () => {
    refusedOnce({ source: 'none' });
    show();
    type('Sender name', 'Mine');
    await press('Save');
    expect(await warning()).toContain('removed since you opened them, so nothing was saved');
    expect(field('Email address').value).toBe(fields.username);
    expect(field('Sender name').value).toBe('Mine');
    expect(screen.queryByRole('button', { name: 'Remove' })).toBeNull();
    type('App password', 'once more');
    await press('Save');
    expect(sent(1)).toMatchObject({ savedAt: 'none', body: { password: 'once more' } });
  });

  const NO_LOGIN = { host: 'mail.example.org', port: 25, secure: false, username: '' };
  const ASKED = 'Enter the password, then save again to set them up once more.';
  const NOT_ASKED = 'Save again to set them up once more.';
  it.each([
    ['asks for the password first', {}, '', ASKED],
    ['asks for none that was typed already', {}, 'mine', NOT_ASKED],
    ['asks for none where there is no login', NO_LOGIN, '', NOT_ASKED],
  ])('says how to set removed settings up again, and %s', async (_, now, password, how) => {
    refusedOnce({ source: 'none' });
    const hasPassword = !('username' in now);
    show(saved({ ...now, hasPassword }, OPENED));
    if (password) {
      type('App password', password);
    }
    await press('Save');
    expect(await warning()).toContain(`The form still shows them. ${how}`);
  });

  it('removes nothing that was not on screen, and shows it instead', async () => {
    refusedOnce(saved(MICROSOFT));
    show();
    await press('Remove');
    const dialog = within(screen.getByRole('alertdialog'));
    await userEvent.click(dialog.getByRole('button', { name: 'Remove' }));
    expect(sent(0)).toEqual({ do: 'remove', savedAt: OPENED });
    expect(await warning()).toContain('so nothing was removed');
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(field('Email address').value).toBe('theirs@example.org');
  });

  it('sends no test with a password that is newer than the page', async () => {
    refusedOnce(saved());
    show();
    await press('Send me a test email');
    expect(sent(0)).toEqual({ do: 'test', body: fields, savedAt: OPENED });
    expect(await warning()).toContain('so no test email was sent');
    action.mockResolvedValue({ kind: 'tested', result: 'ok' });
    await press('Send me a test email');
    expect(sent(1)).toEqual({ do: 'test', body: fields, savedAt: LATER });
  });

  it('keeps everything as typed when the newer settings could not be read', async () => {
    refusedOnce(null);
    show();
    type('Sender name', 'Mine');
    await press('Save');
    expect(await warning()).toContain('Try again in a moment. What you typed stays here.');
    expect(field('Sender name').value).toBe('Mine');
    await press('Save');
    expect(sent(1)).toMatchObject({ savedAt: OPENED });
  });
});

describe('a save that got no answer, and may have been stored', () => {
  const lostOnce = () => action.mockResolvedValueOnce({ kind: 'unreachable' });
  const again = async () => {
    await press('Save');
    await warning();
  };

  it.each<[string, object, boolean]>([
    ['is there now', { fromName: 'Mine' }, false],
    ['is there, beside a new address', { fromName: 'Mine', fromAddress: 'new@example.org' }, false],
    ['was typed over', { fromName: 'Theirs' }, true],
  ])('keeps the old name that is put back when the new one %s', async (_, now, isTheirs) => {
    lostOnce();
    refusedOnce(saved(now));
    show();
    type('Sender name', 'Mine');
    await again();
    type('Sender name', 'Courses');
    await press('Save');
    // My own unanswered save is nobody else's change.
    expect((await warning())?.includes('Sender name is now “Theirs”.')).toBe(isTheirs);
    expect((await warning())?.includes('is now')).toBe(isTheirs);
    expect(field('Sender name').value).toBe('Courses');
    await press('Save');
    expect(sent(2)).toMatchObject({ body: { ...fields, ...now, fromName: 'Courses' } });
  });

  it('names the old name that someone put back over mine', async () => {
    lostOnce();
    refusedOnce(saved());
    show();
    type('Sender name', 'Mine');
    await again();
    await press('Save');
    expect(await warning()).toContain('Sender name is now “Courses”.');
    expect(field('Sender name').value).toBe('Mine');
  });

  it('keeps the old account that is put back, with its provider', async () => {
    lostOnce();
    refusedOnce(saved({ username: 'mine@example.org' }));
    show();
    type('Email address', 'mine@example.org');
    type('App password', 'for mine');
    await again();
    type('Email address', fields.username);
    type('App password', '');
    await press('Save');
    expect(await warning()).not.toContain('is now');
    expect(field('Email address').value).toBe(fields.username);
    expect(isChosen(/Google/)).toBe('true');
  });

  it('is forgotten once an answer comes', async () => {
    lostOnce();
    action.mockResolvedValueOnce({ kind: 'saved', settings: saved({ fromName: 'Mine' }) });
    refusedOnce(saved({ fromName: 'Theirs' }));
    show();
    type('Sender name', 'Mine');
    await again();
    await press('Save');
    await press('Save');
    expect(await warning()).not.toContain('is now');
    expect(field('Sender name').value).toBe('Theirs');
  });
});

it('names no change where a space around the name is the only difference', async () => {
  refusedOnce(saved({ fromName: 'Mine', fromAddress: 'new@example.org' }));
  show();
  type('Sender name', 'Mine ');
  await press('Save');
  expect(await warning()).not.toContain('is now');
});

it('keeps a password of spaces only, as those of a password are stored', async () => {
  refusedOnce(saved({ fromName: 'Theirs' }));
  show();
  type('App password', '  ');
  await press('Save');
  await warning();
  expect(field('App password').value).toBe('  ');
});
