import { oneLine } from './escape.js';
import { noticeHtml, type MailWords } from './invite-html.js';
import { inviteColours } from './invite-message.js';
import { type MailMessage } from './mailer.js';
import { sentenceText } from './sentence.js';

interface SignUpMail {
  email: string;
  name: string;
  slug: string;
  /** The install's configured public origin. */
  webOrigin: string;
  /** Absent for an address that already belongs to someone. */
  code?: string;
  minutes: number;
}

// Even plain-text readers turn a domain, an email or a URL into a link.
function companyName(value: string): string {
  const name = oneLine(value);
  return /[@。]|[.:]\S|[\\/]{2}/u.test(name.normalize('NFKC')) ? 'your company' : name;
}

function wordsFor(input: SignUpMail): MailWords {
  const greeting = 'Hi there,';
  const footer = [
    'This is an automated message. Please do not reply.',
    'If you didn’t request this, you can ignore this email.',
  ];
  if (input.code === undefined) {
    return {
      title: 'You already have an account',
      preheader: 'Sign in to continue learning.',
      greeting,
      message: { before: 'You already have an account with this email address.' },
      details: [{ before: 'Sign in to continue where you left off.' }],
      footer,
    };
  }
  const address = `${input.webOrigin}/${encodeURIComponent(oneLine(input.slug))}`;
  const lifetime = input.minutes === 1 ? '1 minute' : `${input.minutes} minutes`;
  return {
    title: 'Your company sign-up code',
    preheader: 'Enter the code on the sign-up page to confirm your email.',
    greeting,
    message: { before: 'Your sign-up code is ', strong: input.code, after: '.' },
    details: [
      {
        before: 'Enter it on the sign-up page to create ',
        strong: companyName(input.name),
        after: '.',
      },
      { before: `Your company address will be ${address}` },
      { before: `This code expires in ${lifetime}. Don’t share it with anyone.` },
    ],
    footer,
  };
}

export function companySignUpMessage(input: SignUpMail): MailMessage {
  const words = wordsFor(input);
  const action =
    input.code === undefined
      ? { label: 'Sign in', url: `${input.webOrigin}/auth/sign-in` }
      : undefined;
  const text = [
    words.greeting,
    ...[words.message, ...words.details].map(sentenceText),
    ...(action ? [`${action.label}\n${action.url}`] : []),
    words.footer.join(' '),
  ].join('\n\n');
  return {
    to: oneLine(input.email),
    subject: words.title,
    html: noticeHtml(words, inviteColours(undefined), action),
    text,
  };
}
