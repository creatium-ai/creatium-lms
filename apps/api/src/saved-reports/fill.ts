import { queueReportEmails } from '@open-lms/db';
import { reasonOf } from '../errors.js';
import { type MailQueue } from '../mail-queue/send.js';

/** Adds the reports that are due to the mail queue. Gives how many times that failed. */
export async function fillReports({ db, log }: Pick<MailQueue, 'db' | 'log'>): Promise<number> {
  try {
    const reports = await queueReportEmails(db);
    if (reports > 0) {
      log({ level: 'info', msg: 'reports added to the queue', reports });
    }
    return 0;
  } catch (err) {
    log({ level: 'error', msg: 'reports not looked at', error: reasonOf(err) });
    return 1;
  }
}
