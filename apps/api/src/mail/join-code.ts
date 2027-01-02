import { codeHtml, type CodeWords } from './code-html.js';
import { oneLine } from './escape.js';
import { inviteColours } from './invite-message.js';
import { type MailMessage } from './mailer.js';
import { companyInSignUp } from './names.js';
import { sentenceText } from './sentence.js';

interface JoinMail {
  email: string;
  /** The company to join. */
  company: string;
  code: string;
  minutes: number;
  /** The main color of the company, when it has one. */
  color?: string;
}

const wordsFor = ({ company, code, minutes }: JoinMail): CodeWords => ({
  title: `Your code to join ${companyInSignUp(company)}: ${code}`,
  preheader: 'Enter the code on the page where you asked for it.',
  purpose: { before: 'Use this code to join ', strong: companyInSignUp(company), after: '.' },
  code,
  label: 'is your code',
  expiry: [
    `Your code is valid for ${minutes === 1 ? '1 minute' : `${minutes} minutes`}.`,
    'After that, please request a new one.',
  ],
  footer: [
    'This is an automated message. Please do not reply.',
    'If you did not request this, please ignore this email. Never share the code with anyone.',
  ],
});

export function joinCodeMessage(input: JoinMail): MailMessage {
  const words = wordsFor(input);
  const text = [
    sentenceText(words.purpose),
    `${words.code}\n${words.label}`,
    words.expiry.join('\n'),
    words.footer.join('\n'),
  ].join('\n\n');
  return {
    to: oneLine(input.email),
    subject: oneLine(words.title),
    html: codeHtml(words, inviteColours(input.color)),
    text,
  };
}
