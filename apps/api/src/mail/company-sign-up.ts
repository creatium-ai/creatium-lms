import { codeHtml, type CodeWords } from './code-html.js';
import { oneLine } from './escape.js';
import { inviteColours } from './invite-message.js';
import { type MailMessage } from './mailer.js';
import { companyInSignUp } from './names.js';
import { sentenceText } from './sentence.js';

interface SignUpMail {
  email: string;
  /** The company to make. */
  name: string;
  /** What this install calls itself. */
  lmsName: string;
  code: string;
  /** The address already belongs to someone. The code signs them in. */
  known: boolean;
  /** The code of a known person may make the company as well. Whether it does is known later. */
  mayMake: boolean;
  minutes: number;
}

const footer = (asked: string): string[] => [
  'This is an automated message. Please do not reply.',
  `You’re receiving this email because ${asked}.`,
  'If you did not request this, please ignore this email. Never share the code with anyone.',
];

const expiry = (minutes: number): string[] => [
  `Your code is valid for ${minutes === 1 ? '1 minute' : `${minutes} minutes`}.`,
  'After that, please request a new one.',
];

const signInWords = ({ code, lmsName, minutes }: SignUpMail): CodeWords => ({
  title: `Your sign-in code to ${lmsName}: ${code}`,
  preheader: 'Enter the code on the page where you asked for it.',
  purpose: {
    before: 'You already have an account. Use this code to sign in to ',
    strong: lmsName,
    after: '.',
  },
  code,
  label: 'is your sign-in code',
  expiry: expiry(minutes),
  footer: footer(`you requested to sign in to ${lmsName}`),
});

// The sign-in after it decides, so these words are true with and without a new LMS.
const signInAndMakeWords = ({ code, lmsName, minutes, name }: SignUpMail): CodeWords => ({
  title: `Your code to sign in and make a new LMS: ${code}`,
  preheader: 'Only want to sign in? Then do not use this code.',
  purpose: {
    before: 'You already have an account. This code signs you in and also makes ',
    strong: companyInSignUp(name),
    after:
      ', if your account can have a new LMS. ' +
      'If you only want to sign in, ignore this code and use the sign-in page.',
  },
  code,
  label: 'is your code',
  expiry: expiry(minutes),
  footer: footer(`you requested a new LMS on ${lmsName}`),
});

const signUpWords = ({ code, lmsName, minutes, name }: SignUpMail): CodeWords => ({
  title: `Your sign-up code to ${lmsName}: ${code}`,
  preheader: 'Enter the code on the sign-up page to confirm your email.',
  purpose: {
    before: 'Use this code to create ',
    strong: companyInSignUp(name),
    after: ` on ${lmsName}.`,
  },
  code,
  label: 'is your sign-up code',
  expiry: expiry(minutes),
  footer: footer(`you requested to sign up for ${lmsName}`),
});

function wordsFor(input: SignUpMail): CodeWords {
  if (!input.known) {
    return signUpWords(input);
  }
  return input.mayMake ? signInAndMakeWords(input) : signInWords(input);
}

export function companySignUpMessage(input: SignUpMail): MailMessage {
  return codeMessage(input.email, wordsFor(input));
}

export function domainJoinMessage({
  email,
  code,
  name,
  minutes,
}: Pick<SignUpMail, 'email' | 'code' | 'name' | 'minutes'>): MailMessage {
  return codeMessage(email, {
    title: 'Your code to join a learning platform',
    preheader: 'Enter this code where you asked to join.',
    purpose: {
      before: 'Use this code to confirm your work email for ',
      strong: companyInSignUp(name),
      after: '.',
    },
    code: `${code.slice(0, 5)} ${code.slice(5)}`,
    label: 'is your code',
    expiry: expiry(minutes),
    footer: footer('someone asked to join with this address'),
  });
}

function codeMessage(email: string, words: CodeWords): MailMessage {
  const text = [
    sentenceText(words.purpose),
    `${words.code}\n${words.label}`,
    words.expiry.join('\n'),
    words.footer.join('\n'),
  ].join('\n\n');
  return {
    to: oneLine(email),
    subject: oneLine(words.title),
    html: codeHtml(words, inviteColours(undefined)),
    text,
  };
}
