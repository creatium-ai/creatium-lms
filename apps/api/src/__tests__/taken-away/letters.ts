import { schema } from '@open-lms/db';
import { sql } from 'drizzle-orm';
import { type LogEntry } from '../../http/request-context.js';
import { fakeMailer } from '../../mail/mailer.js';
import { sendWaiting, type MailQueue } from '../../mail-queue/send.js';
import { queueMail } from '../../mail-queue/writers.js';
import { type Company } from './company.js';
import { COURSES } from './contents.js';

/** Sends every email that waits and every reminder, and says which courses each person reads of. */
export async function sendAll({ db }: Company) {
  await db.update(schema.dueReminderSettings).set({ lookedAt: sql`now() - interval '2 hours'` });
  const mailer = fakeMailer();
  const problems: LogEntry[] = [];
  const queue: MailQueue = {
    db,
    log: (entry) => void (entry.level === 'info' || problems.push(entry)),
    ...queueMail(mailer, 'https://learn.example.test'),
  };
  const { signal } = new AbortController();
  // Not the whole round: what looks for a restored database cannot run inside a transaction.
  await queue.fill?.(queue, signal);
  await db.update(schema.mailQueue).set({ sendAt: sql`now() - interval '1 minute'` });
  await sendWaiting(queue, signal);
  const about: Record<string, string[]> = {};
  for (const { to, text } of mailer.sent) {
    const titles = Object.keys(COURSES).filter((title) => text.includes(title));
    about[to] = [...new Set([...(about[to] ?? []), ...titles])];
  }
  return { problems, about };
}
