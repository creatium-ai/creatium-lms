import {
  dropEmail,
  emailFailed,
  emailNotWritten,
  emailSent,
  takeEmail,
  type Database,
  type Failure,
  type TakenEmail,
} from '@open-lms/db';
import { reasonOf } from '../errors.js';
import { type Log } from '../http/request-context.js';
import { type Mailer, type MailMessage, type MailResult } from '../mail/mailer.js';

/** Writes an email from what is true now, or nothing when there is nothing left to say. */
export type WriteEmail = (db: Database, email: TakenEmail) => Promise<MailMessage | undefined>;

export interface MailQueue {
  db: Database;
  mailer: Mailer;
  /** Who writes each kind of email. The kinds not in here are left in the queue. */
  writers: Readonly<Record<string, WriteEmail>>;
  /** Kinds that need a link, when the LMS has no web address. They wait as without a mail server. */
  needLinks?: readonly string[];
  /** Adds due mail before sending, logging failures and returning their count. */
  fill?: (queue: Pick<MailQueue, 'db' | 'log'>, stopping: AbortSignal) => Promise<number | void>;
  log: Log;
  /** Whose email got no answer last, until the mail server answers for anybody. Kept between rounds. */
  unanswered?: string;
}

/** The most emails one server sends in one round, a minute long. */
export const EMAILS_PER_ROUND = 30;

// The server said no to this address or this mail for good. A 4xx asks to try again later.
const REFUSED = /^(EENVELOPE|EMESSAGE)(?! 4)/;
// About this mail only: the next one may go through.
const ABOUT_THE_MAIL = /^(EENVELOPE|EMESSAGE)\b/;

type NotSent = Exclude<MailResult, { outcome: 'sent' }>;

function failureOf(result: NotSent): Failure {
  const failure = result.outcome === 'failed' ? result.reason : 'NO_MAIL_SERVER';
  if (result.outcome === 'failed' && result.unsure) {
    return { failure, is: 'unsure' };
  }
  if (!ABOUT_THE_MAIL.test(failure)) {
    return { failure, is: 'unusable' };
  }
  return { failure, is: REFUSED.test(failure) ? 'refused' : 'later' };
}

/**
 * One address without an answer says little of the mail server: only that email waits. For a second
 * person in a row it is the server.
 */
function judged(queue: MailQueue, { userId }: TakenEmail, result: NotSent): Failure {
  const failed = failureOf(result);
  if (failed.is === 'later' || failed.is === 'refused') {
    queue.unanswered = undefined;
  }
  if (failed.failure !== 'DEADLINE' || failed.is !== 'unusable') {
    return failed;
  }
  const isFirst = (queue.unanswered ?? userId) === userId;
  queue.unanswered = userId;
  return isFirst ? { ...failed, is: 'later' } : failed;
}

const WORDS: Readonly<Record<Failure['is'], string>> = {
  later: 'email not sent yet',
  refused: 'email refused',
  unsure: 'email may not have arrived',
  unusable: 'email not sent yet',
};

async function finish(queue: MailQueue, email: TakenEmail, result: MailResult): Promise<void> {
  const { db, log } = queue;
  const about = { kind: email.kind, personId: email.userId };
  if (result.outcome === 'sent') {
    queue.unanswered = undefined;
    await emailSent(db, email);
    log({ level: 'info', msg: 'email sent', ...about });
    return;
  }
  const failed = judged(queue, email, result);
  const reason = failed.failure;
  const minutes = await emailFailed(db, email, failed);
  log({ level: 'warn', msg: WORDS[failed.is], ...about, reason });
  if (minutes !== undefined) {
    log({ level: 'error', msg: 'emails paused', reason, minutes });
  }
}

async function sendOne(queue: MailQueue, email: TakenEmail): Promise<boolean> {
  const { db, mailer, writers, log } = queue;
  let message: MailMessage | undefined;
  try {
    message = await writers[email.kind](db, email);
  } catch (err) {
    await emailNotWritten(db, email);
    log({ level: 'error', msg: 'email not written', kind: email.kind, error: reasonOf(err) });
    return false;
  }
  if (!message) {
    await dropEmail(db, email);
    return true;
  }
  const result = await mailer.send({ ...message, automatic: true });
  await finish(queue, email, result);
  return result.outcome === 'sent';
}

/** Sends what waits, one after the other, until the round is full or `stopping` says so. */
export async function sendWaiting(queue: MailQueue, stopping: AbortSignal) {
  const kinds = Object.keys(queue.writers);
  const counts = { succeeded: 0, failed: 0 };
  for (let sent = 0; sent < EMAILS_PER_ROUND && !stopping.aborted; sent += 1) {
    const email = await takeEmail(queue.db, { kinds });
    if (!email) {
      break;
    }
    counts[(await sendOne(queue, email)) ? 'succeeded' : 'failed'] += 1;
  }
  return counts;
}
