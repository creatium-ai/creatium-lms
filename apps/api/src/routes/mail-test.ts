import { MailSettingsBody, MailSettingsSeen, MailTestResult } from '@open-lms/contracts';
import { takeMailTest, type Database } from '@open-lms/db';
import { ApiError } from '../errors.js';
import { type Api } from '../http/route.js';
import { seenOf } from '../http/seen.js';
import { type MailResult } from '../mail/mailer.js';
import { type SmtpSettings } from '../mail/settings.js';
import { smtpMailer } from '../mail/smtp.js';
import { settingsFor } from '../modules/mail-settings/input.js';
import { type MailAdmin } from '../modules/mail-settings/settings.js';

// What answers but is no mail server reads the same as nothing there: the test is no way to look
// around the network the LMS runs in.
const UNREACHABLE = new Set([
  'EPROTOCOL',
  'DEADLINE',
  'EDNS',
  'ESOCKET',
  'ECONNECTION',
  'ETIMEDOUT',
  'ETLS',
  'ECONNREFUSED',
  'ECONNRESET',
]);

function answerOf(sent: MailResult): MailTestResult {
  if (sent.outcome !== 'failed') {
    return { result: sent.outcome === 'sent' ? 'ok' : 'other' };
  }
  const [code] = sent.reason.split(' ');
  if (code === 'EAUTH') {
    return { result: 'sign_in_refused' };
  }
  if (code === 'ESENDER') {
    return { result: 'sender_refused' };
  }
  return { result: UNREACHABLE.has(code) ? 'unreachable' : 'other' };
}

async function sendTest(settings: SmtpSettings, to: string): Promise<MailTestResult> {
  const text = 'This is a test email from your learning platform. Your mail server is working.';
  const mailer = smtpMailer(settings);
  try {
    return answerOf(await mailer.send({ to, subject: 'Test email', text, html: `<p>${text}</p>` }));
  } finally {
    mailer.close();
  }
}

/** A separate connection, used once. Only the person who asked can receive the test. */
export function registerMailTest(
  api: Api,
  db: () => Database,
  mail: MailAdmin,
  beforeBody: () => Promise<void>,
): void {
  api.route({
    method: 'post',
    path: '/admin/mail/test',
    access: 'platform.manage',
    beforeBody,
    query: MailSettingsSeen,
    body: MailSettingsBody,
    response: MailTestResult,
    errors: ['conflict', 'too_many_requests'],
    handler: async ({ query, body, principal }) => {
      const { settings } = await settingsFor(db(), mail, { body, seen: seenOf(query) });
      if (!(await takeMailTest(db(), principal.id))) {
        throw new ApiError(
          'too_many_requests',
          'Wait 15 minutes before sending another test email.',
        );
      }
      return sendTest(settings, principal.email);
    },
  });
}
