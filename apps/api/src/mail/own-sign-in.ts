import { type OwnSignInAction } from '@open-lms/db';
import { oneLine } from './escape.js';
import { noticeHtml, type MailWords } from './invite-html.js';
import { inviteColours } from './invite-message.js';
import { type MailMessage } from './mailer.js';
import { sentenceText } from './sentence.js';

const HAPPENED: Record<OwnSignInAction, { title: string; before: string }> = {
  'person.password_created': {
    title: 'A password was added to your account',
    before:
      'A password was added to your account. You can also still sign in with an emailed code.',
  },
  'person.password_changed': {
    title: 'Your password was changed',
    before: 'The password of your account was changed.',
  },
  'person.two_step_on': {
    title: 'Two-step sign-in is on',
    before: 'Your account now asks for a code from your authenticator app at each sign-in.',
  },
  'person.two_step_off': {
    title: 'Two-step sign-in is off',
    before: 'Your account no longer asks for a code from an authenticator app.',
  },
  'person.google_unlinked': {
    title: 'Google was disconnected from your account',
    before:
      'Google was disconnected. You can still sign in with your email. Signing in again with “Continue with Google” reconnects your Google account.',
  },
};

/** To the owner of the account after each change. It holds no password, code or link. */
export function ownSignInMessage(to: string, action: OwnSignInAction): MailMessage {
  const { title, before } = HAPPENED[action];
  const words: MailWords = {
    title,
    preheader: before,
    greeting: 'Hi there,',
    message: { before },
    details: [
      { before: 'If this was you, there is nothing to do.' },
      { before: 'If it was not, tell your administrator at once, and change your password.' },
    ],
    footer: ['This is an automated message. Please do not reply.'],
  };
  const text = [
    words.greeting,
    ...[words.message, ...words.details].map(sentenceText),
    words.footer.join(' '),
  ].join('\n\n');
  return {
    to: oneLine(to),
    subject: title,
    html: noticeHtml(words, inviteColours(undefined)),
    text,
    automatic: true,
  };
}
