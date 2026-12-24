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
  code: string;
  /** The address already belongs to someone. The code signs them in. */
  known: boolean;
  minutes: number;
}

// Even plain-text readers turn a domain, an email or a URL into a link.
function companyName(value: string): string {
  const name = oneLine(value);
  return /[@。]|[.:]\S|[\\/]{2}/u.test(name.normalize('NFKC')) ? 'your company' : name;
}

const GREETING = 'Hi there,';
const FOOTER = [
  'This is an automated message. Please do not reply.',
  'If you didn’t request this, you can ignore this email.',
];

const expiry = ({ minutes }: SignUpMail) => {
  const lifetime = minutes === 1 ? '1 minute' : `${minutes} minutes`;
  return { before: `This code expires in ${lifetime}. Don’t share it with anyone.` };
};

const signInWords = (input: SignUpMail): MailWords => ({
  title: 'Your sign-in code',
  preheader: 'Enter the code on the page where you asked for it.',
  greeting: GREETING,
  message: { before: 'Your sign-in code is ', strong: input.code, after: '.' },
  details: [
    { before: 'You already have an account. Enter the code where you asked for it to sign in.' },
    expiry(input),
  ],
  footer: FOOTER,
});

function signUpWords(input: SignUpMail): MailWords {
  const address = `${input.webOrigin}/${encodeURIComponent(oneLine(input.slug))}`;
  return {
    title: 'Your company sign-up code',
    preheader: 'Enter the code on the sign-up page to confirm your email.',
    greeting: GREETING,
    message: { before: 'Your sign-up code is ', strong: input.code, after: '.' },
    details: [
      {
        before: 'Enter it on the sign-up page to create ',
        strong: companyName(input.name),
        after: '.',
      },
      { before: `Your company address will be ${address}` },
      expiry(input),
    ],
    footer: FOOTER,
  };
}

export function companySignUpMessage(input: SignUpMail): MailMessage {
  const words = input.known ? signInWords(input) : signUpWords(input);
  const text = [
    words.greeting,
    ...[words.message, ...words.details].map(sentenceText),
    words.footer.join(' '),
  ].join('\n\n');
  return {
    to: oneLine(input.email),
    subject: words.title,
    html: noticeHtml(words, inviteColours(undefined)),
    text,
  };
}
