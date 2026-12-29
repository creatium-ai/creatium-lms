import { createTransport, type Transporter } from 'nodemailer';
import { withDeadline } from './deadline.js';
import { type Mailer, type MailResult } from './mailer.js';
import { type SmtpSettings } from './settings.js';
import { transportOptions } from './transport-options.js';

export interface SmtpMailer extends Mailer {
  /** Ends the connections it keeps open between mails. */
  close(): void;
}

/** All the time one mail gets, the wait for a free connection included. */
export const SEND_DEADLINE_MS = 10_000;

// Of RFC 3834.
const BY_ITSELF = { 'Auto-Submitted': 'auto-generated' };

const CODE = /^[A-Z_]{1,40}$/;

// What Node.js says of a certificate it does not trust, or of a server that does not speak TLS.
const TLS_FAULT =
  /CERT|LEAF_SIGNATURE|^INVALID_(CA|PURPOSE)$|^HOSTNAME_MISMATCH$|^ERR_(SSL|TLS)_|^EPROTO$/;

interface MailFault {
  code?: unknown;
  /** The code of the socket, where the library put its own over it. */
  originalCode?: unknown;
  responseCode?: unknown;
  command?: unknown;
}

function classOf({ code, originalCode, command }: MailFault): unknown {
  if (code === 'ESOCKET' && typeof originalCode === 'string' && TLS_FAULT.test(originalCode)) {
    return 'ETLS';
  }
  // EENVELOPE also covers a refused recipient. Never return the actual command or reply.
  return code === 'EENVELOPE' && command === 'MAIL FROM' ? 'ESENDER' : code;
}

// The library's code and the server's number say enough; its message can hold the address.
function reasonOf(err: unknown): string {
  const fault = (err ?? {}) as MailFault;
  const { responseCode } = fault;
  const classification = classOf(fault);
  const name =
    typeof classification === 'string' && CODE.test(classification) ? classification : 'ERROR';
  return typeof responseCode === 'number' ? `${name} ${responseCode}` : name;
}

// Once the server has read the end of a mail, only its answer says whether it took it.
const answered = (err: unknown): boolean =>
  typeof (err as MailFault | undefined)?.responseCode === 'number';

/** Tells when the whole of a mail was read for sending. The library itself does not say. */
function watchHandedOver(transport: Pick<Transporter, 'use'>): (signal: AbortSignal) => boolean {
  const handedOver = new WeakSet<AbortSignal>();
  transport.use('stream', ({ data, message }, done) => {
    const { signal } = data;
    message.processFunc((body) => {
      body.once('end', () => signal && handedOver.add(signal));
      return body;
    });
    done();
  });
  return (signal) => handedOver.has(signal);
}

/**
 * Sends through any SMTP server. A few connections are kept open, so a long list goes quickly.
 * Every send ends within `deadlineMs`, whatever the server does or does not do.
 */
export function smtpMailer(settings: SmtpSettings, deadlineMs = SEND_DEADLINE_MS): SmtpMailer {
  const { from } = settings;
  const transport = createTransport(transportOptions(settings));
  const wasHandedOver = watchHandedOver(transport);
  return {
    configured: true,
    send({ automatic, ...message }): Promise<MailResult> {
      const givenUp = new AbortController();
      const { signal } = givenUp;
      const failed = (reason: string, answer = false): MailResult => ({
        outcome: 'failed',
        reason,
        ...(!answer && wasHandedOver(signal) && { unsure: true }),
      });
      const sending = transport
        .sendMail({ from, ...message, headers: automatic && BY_ITSELF, signal })
        .then(
          (): MailResult => ({ outcome: 'sent' }),
          (err: unknown) => failed(reasonOf(err), answered(err)),
        );
      // Aborting takes this mail off the queue, or closes the one connection that holds it.
      return withDeadline(sending, deadlineMs, () => {
        givenUp.abort();
        return failed('DEADLINE');
      });
    },
    close: () => transport.close(),
  };
}
