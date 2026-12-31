import {
  endOverdueEmails,
  endRestoredEmails,
  noteLinks,
  noteNoMailServer,
  type EndedRow,
} from '@open-lms/db';
import { reasonOf } from '../errors.js';
import { jobSchedule } from '../jobs/track.js';
import { sendWaiting, type MailQueue } from './send.js';

const EVERY_MS = 60_000;

function logEnded(log: MailQueue['log'], ended: readonly EndedRow[]): void {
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
export async function lookAtMailQueue(queue: MailQueue, stopping: AbortSignal) {
  const { configured } = queue.mailer;
  let failed = 0;
  const endedClaims = new Set<string>();
  try {
    if (!configured) {
      await noteNoMailServer(queue.db);
    }
    const restored = await endRestoredEmails(queue.db);
    failed += restored.length;
    logEnded(queue.log, restored);
    await noteLinks(queue.db, { kinds: Object.keys(queue.writers), needLinks: queue.needLinks });
    const kinds = [...Object.keys(queue.writers), ...(queue.needLinks ?? [])];
    await endOverdueEmails(queue.db, kinds, (batch) => {
      for (const { claim } of batch) {
        if (claim === null) {
          failed += 1;
        } else {
          endedClaims.add(claim);
        }
      }
      logEnded(queue.log, batch);
    });
    if (!configured) {
      return { succeeded: 0, failed: failed + endedClaims.size };
    }
    failed += (await queue.fill?.(queue, stopping)) ?? 0;
    const sent = await sendWaiting(queue, stopping);
    return { succeeded: sent.succeeded, failed: sent.failed + failed + endedClaims.size };
  } catch (err) {
    queue.log({ level: 'error', msg: 'mail queue not looked at', error: reasonOf(err) });
    return { succeeded: 0, failed: failed + endedClaims.size + 1 };
  }
}

/**
 * Looks now and then every minute. Safe on several API servers at once. What it returns stops it,
 * and waits for the email that is on its way.
 */
export function startMailQueue(queue: MailQueue): () => Promise<void> {
  const stopping = new AbortController();
  const stop = jobSchedule({
    db: queue.db,
    name: 'mail',
    log: queue.log,
    work: () => lookAtMailQueue(queue, stopping.signal),
    everyMs: EVERY_MS,
  });
  return async () => {
    stopping.abort();
    await stop();
  };
}
