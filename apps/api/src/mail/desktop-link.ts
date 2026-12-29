import { buttonHtml, type ButtonWords } from './invite-html.js';
import { inviteColours } from './invite-message.js';
import { type MailMessage } from './mailer.js';

const words: ButtonWords = {
  title: 'Get the desktop app',
  preheader: 'Open this link on your Windows PC or Mac.',
  greeting: 'Hi there,',
  message: { before: 'Open this link on your computer and sign in to download the desktop app.' },
  details: [],
  button: 'Open downloads',
  fallback: { question: 'Button not working?', link: 'Open the downloads page' },
  footer: ['You requested this email from your learning platform.'],
};

export function desktopLinkMessage(to: string, url: string): MailMessage {
  return {
    to,
    subject: words.title,
    text: [words.greeting, words.message.before, url, ...words.footer].join('\n\n'),
    html: buttonHtml(words, inviteColours(undefined), { url }),
  };
}
