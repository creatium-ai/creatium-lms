import { type OwnSignInAction, type OwnSignInLetter } from '@open-lms/db';
import { oneLine } from './escape.js';
import { noticeHtml, type MailWords } from './invite-html.js';
import { inviteColours } from './invite-message.js';
import { type MailLogo } from './logo.js';
import { type MailMessage } from './mailer.js';
import { companyWords } from './names.js';
import { sentenceText } from './sentence.js';

const HAPPENED: Record<OwnSignInAction, { title: string; advice?: string }> = {
  'person.password_created': {
    title: 'A password was added to your account',
    advice: 'You can still sign in with an emailed code.',
  },
  'person.password_changed': { title: 'Your password was changed' },
  'person.two_step_on': {
    title: 'Two-step sign-in is on',
    advice: 'Your account now asks for a code from your authenticator app at each sign-in.',
  },
  'person.two_step_off': {
    title: 'Two-step sign-in is off',
    advice: 'Your account no longer asks for a code from an authenticator app.',
  },
  'person.google_unlinked': {
    title: 'Google was disconnected from your account',
    advice:
      'You can still sign in with your email. Signing in again with “Continue with Google” reconnects your Google account.',
  },
};

const when = new Intl.DateTimeFormat('en-US', {
  dateStyle: 'long',
  timeStyle: 'long',
  timeZone: 'UTC',
  hourCycle: 'h23',
});

/** To the owner of the account after each change. It holds no password, code or link. */
export function ownSignInMessage(
  letter: OwnSignInLetter,
  look: { logo?: MailLogo; color?: string } = {},
): MailMessage {
  const { title, advice } = HAPPENED[letter.action];
  const { the, name, platform } = companyWords(letter.company.name, { noLinks: true });
  const before = `${title} for ${the}`;
  const changed = `This change was made on ${when.format(letter.changedAt)}.`;
  const words: MailWords = {
    title: name,
    preheader: changed,
    greeting: 'Hi there,',
    message: { before, strong: name, after: `${platform}.` },
    details: [
      { before: changed },
      ...(advice ? [{ before: advice }] : []),
      { before: 'If this was you, there is nothing to do.' },
      { before: 'If it was not, tell your administrator at once and change your password.' },
    ],
    footer: ['This is an automated message. Please do not reply.'],
  };
  const text = [
    words.greeting,
    ...[words.message, ...words.details].map(sentenceText),
    words.footer.join(' '),
  ].join('\n\n');
  return {
    to: oneLine(letter.to),
    subject: `${before}${name}${platform}`,
    html: noticeHtml(words, inviteColours(look.color), look.logo),
    text,
    automatic: true,
  };
}
