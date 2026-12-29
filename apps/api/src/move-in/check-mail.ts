import { ApiError } from '../errors.js';
import { type MoveInDeps } from './deps.js';

const TEXT = 'Email works on your new server. Your LMS is being copied to it now.';

/**
 * Sends the admin one email before anything is copied. People can only come into the new LMS with
 * what is sent to them, so a server that cannot send would leave everybody outside.
 */
export async function checkMail({ mailer, log }: MoveInDeps, to: string): Promise<void> {
  const mail = { to, subject: 'Your LMS is being copied', text: TEXT, html: `<p>${TEXT}</p>` };
  const sent = await mailer.send(mail);
  if (sent.outcome === 'sent') {
    return;
  }
  const failed = sent.outcome === 'failed';
  if (failed) {
    log({ level: 'warn', msg: 'the email before a move was not sent', why: sent.reason });
  }
  const message = failed
    ? 'The mail server did not take an email. Check the email settings, then start again.'
    : 'Set up email on this server first. People need it to come in.';
  throw new ApiError('conflict', message, [{ path: 'mail', message }]);
}
