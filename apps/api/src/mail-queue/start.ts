import { endOverdueEmails, endRestoredEmails, noteNoMailServer } from '@open-lms/db';
import { reasonOf } from '../errors.js';
import { sendWaiting, type MailQueue } from './send.js';

const EVERY_MS = 60_000;

async function endOverdue({ db, log, writers, needLinks = [] }: MailQueue): Promise<void> {
  const kinds = [...Object.keys(writers), ...needLinks];
  const ended = [...(await endRestoredEmails(db)), ...(await endOverdueEmails(db, kinds))];
  for (const { state, failure, kind, userId } of ended) {
    const about = { kind, personId: userId, reason: failure };
    log(
      state === 'unsure'
        ? { level: 'warn', msg: 'email may not have arrived', ...about }
        : { level: 'error', msg: 'email given up', ...about },
    );
  }
}

/** One round: says what nobody will send any more, and sends what it is time for. */
export async function lookAtMailQueue(queue: MailQueue, stopping: AbortSignal): Promise<void> {
  const { configured } = queue.mailer;
  try {
    if (!configured || queue.needLinks) {
      await noteNoMailServer(queue.db);
    }
    await endOverdue(queue);
    if (configured) {
      await queue.fill?.(queue, stopping);
      await sendWaiting(queue, stopping);
    }
  } catch (err) {
    queue.log({ level: 'error', msg: 'mail queue not looked at', error: reasonOf(err) });
  }
}

/**
 * Looks now and then every minute. Safe on several API servers at once. What it returns stops it,
 * and waits for the email that is on its way.
 */
export function startMailQueue(queue: MailQueue): () => Promise<void> {
  const stopping = new AbortController();
  let round: Promise<void> | undefined;
  const look = (): void => {
    round ??= lookAtMailQueue(queue, stopping.signal).finally(() => {
      round = undefined;
    });
  };
  look();
  const timer = setInterval(look, EVERY_MS);
  timer.unref();
  return async () => {
    clearInterval(timer);
    stopping.abort();
    await round;
  };
}
