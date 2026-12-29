import { companiesToRemind, queueReminders } from '@open-lms/db';
import { reasonOf } from '../errors.js';
import { type MailQueue } from '../mail-queue/send.js';

type Fill = NonNullable<MailQueue['fill']>;

/**
 * Adds the reminders of due dates to the mail queue: for each company once an hour, whichever
 * server comes first. One company that fails keeps no other from its reminders, and no email that
 * waits already.
 */
export const fillReminders: Fill = async ({ db, log }, stopping) => {
  let failures = 0;
  const failed = (err: unknown, about = {}): void => {
    failures += 1;
    log({ level: 'error', msg: 'due dates not looked at', ...about, error: reasonOf(err) });
  };
  const companies = await companiesToRemind(db).catch((err: unknown) => {
    failed(err);
    return [];
  });
  for (const organisationId of companies) {
    if (stopping.aborted) {
      break;
    }
    try {
      const reminders = await queueReminders(db, organisationId);
      if (reminders > 0) {
        log({ level: 'info', msg: 'reminders added to the queue', organisationId, reminders });
      }
    } catch (err) {
      failed(err, { organisationId });
    }
  }
  return failures;
};
