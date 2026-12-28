import type { MailTestResult } from '@open-lms/contracts';
import { UNSURE_MESSAGE } from '../../../../_ui/state-copy';
import type { MailAction, MailAnswer, MailFailure, MailField } from './change';

export const PICK = 'Who sends your email?';
export const SERVER = 'Email is set up on the server. Ask whoever runs it to make changes.';
export const UNREADABLE = 'The email settings could not be read. Reload to try again.';

const KEY_FIRST =
  'Ask whoever runs your server to finish setting it up before you save email settings.';
export const NEEDS_KEY = `Email can’t be set up here yet. ${KEY_FIRST}`;
export const PASSWORD_LOST = 'The saved password can no longer be read. Enter it again.';

/** Grey example text in an empty box. The password's is plain words, never a made-up password. */
export const EXAMPLES: Readonly<Record<Exclude<MailField, 'password'>, string>> = {
  host: 'smtp.company.com',
  port: '587',
  username: 'you@company.com',
  fromName: 'Your company',
  fromAddress: 'you@company.com',
};

export const FIELD_ERRORS: Readonly<Record<MailField, string>> = {
  host: 'Enter the mail server name your provider gave you.',
  port: 'Enter a port number from 1 to 65535.',
  username: 'Check the address or user name for this account.',
  password: 'Enter the password for this server and account.',
  fromName: 'Give a name of up to 200 characters, without angle brackets.',
  fromAddress: 'Enter one email address for the sender.',
};

export const TESTED: Readonly<Record<MailTestResult['result'], string>> = {
  ok: 'Test email sent. Check your inbox.',
  sign_in_refused: 'Sign-in failed. Check the account and password.',
  unreachable: 'The mail server did not answer. Check the server and port.',
  sender_refused: 'The provider refused the sender address. Try the address you sign in with.',
  other: 'The email could not be sent. Check your settings and try again.',
};

export const FAILURES: Readonly<Record<MailFailure['kind'], string>> = {
  invalid: 'Check the fields marked above.',
  remove_first: 'To use a server without a login, remove the saved email settings first.',
  refused: 'You were signed out, or may no longer change email settings.',
  server: SERVER,
  install_key: KEY_FIRST,
  too_many: 'You can send up to 5 test emails in 15 minutes. Wait a little and try again.',
  unreachable: UNSURE_MESSAGE,
  test_unreachable: 'No answer came, so the test email may have been sent. Check your inbox.',
  failed: 'That did not work. Reload to see what is saved now.',
};

const NOT_DONE: Readonly<Record<MailAction['do'], string>> = {
  save: 'nothing was saved',
  test: 'no test email was sent',
  remove: 'nothing was removed',
};

/** Said when the settings are no longer those on screen. It can be the person's own lost save. */
export const MEANWHILE = {
  lead: (how: 'changed' | 'removed', what: MailAction['do']): string =>
    `These settings were ${how} since you opened them, so ${NOT_DONE[what]}.`,
  account: (server: string, username: string): string =>
    username ? `${username} at ${server}` : `${server}, without a login`,
  quoted: (text: string): string => (text ? `“${text}”` : 'empty'),
  password: 'Your password would replace the saved one.',
  decide: 'Yours is still in the form. Save again to use it instead.',
  others: 'The other changes are in the form too.',
  look: 'The form shows what is there now, with what you typed. Check it, then try again.',
  setUpAgain: (needsPassword: boolean): string =>
    needsPassword
      ? 'The form still shows them. Enter the password, then save again to set them up once more.'
      : 'The form still shows them. Save again to set them up once more.',
  notRead: 'Try again in a moment. What you typed stays here.',
} as const;

/** What the form shows of an answer: a changed account is already put into words. */
export type MailNews =
  Exclude<MailAnswer, { kind: 'changed_meanwhile' }> | { kind: 'meanwhile'; message: string };

/** What to say after a save, a test or a removal: good news, or what to do about it. */
export function feedback(answer: MailNews | null) {
  if (!answer) {
    return {};
  }
  if (answer.kind === 'saved') {
    return { status: answer.settings.source === 'none' ? 'Removed.' : 'Saved.' };
  }
  if (answer.kind === 'tested') {
    const message = TESTED[answer.result];
    return answer.result === 'ok' ? { status: message } : { problem: message };
  }
  return { problem: answer.kind === 'meanwhile' ? answer.message : FAILURES[answer.kind] };
}
