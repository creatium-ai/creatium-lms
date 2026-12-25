import { type SavedSupportRequest } from '@open-lms/db';
import { type Principal } from '../auth/principal.js';
import { escapeHtml, oneLine } from '../mail/escape.js';
import { type MailMessage } from '../mail/mailer.js';

type From = Pick<Principal, 'email' | 'displayName'>;

/** What was typed goes in as plain text only, and a reply goes to the person who asked. */
export function supportMessage(
  to: string,
  { email, displayName }: From,
  { request, company }: SavedSupportRequest,
): MailMessage {
  const about = [
    `From: ${oneLine(displayName ? `${displayName}, ${email}` : email)}`,
    `Company: ${oneLine(company.slug ? `${company.name} (${company.slug})` : company.name)}`,
    `Request: ${request.id}`,
  ];
  const subject = oneLine(request.subject);
  return {
    to,
    replyTo: oneLine(email),
    subject,
    text: `${request.message}\n\n${about.join('\n')}`,
    html: `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>${escapeHtml(subject)}</title></head>
<body style="font-family:Arial,sans-serif;font-size:16px;line-height:24px">
<div style="white-space:pre-wrap;overflow-wrap:anywhere">${escapeHtml(request.message)}</div>
<hr>
<p style="overflow-wrap:anywhere">${about.map(escapeHtml).join('<br>')}</p>
</body></html>`,
  };
}
