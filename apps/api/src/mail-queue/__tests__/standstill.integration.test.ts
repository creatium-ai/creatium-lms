import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { schema } from '@open-lms/db';
import { openTestDb, seedOrganisation, seedPerson, type OpenTestDb } from '@open-lms/db/testing';
import { type LogEntry } from '../../http/request-context.js';
import { fakeMailer } from '../../mail/mailer.js';
import { lookAtMailQueue } from '../start.js';
import { sweepMailQueue } from '../sweep.js';

const { mailQueue, mailQueueLook } = schema;
let t: OpenTestDb;
let org: string;
let logged: LogEntry[] = [];
const log = (entry: LogEntry) => void logged.push(entry);
const mailer = fakeMailer();

beforeAll(async () => {
  t = await openTestDb();
  org = await seedOrganisation(t.db);
});
afterAll(() => t.close());

const queue = async (values: Partial<typeof mailQueue.$inferInsert> = {}): Promise<string> => {
  const userId = await seedPerson(t.db, org, { status: 'active' });
  const row = { organisationId: org, userId, kind: 'news', key: userId };
  await t.db.insert(mailQueue).values({ ...row, ...values });
  return userId;
};
const look = () => {
  const news = (_db: unknown, { userId }: { userId: string }) =>
    Promise.resolve({ to: 'a@example.test', subject: userId, html: '', text: '' });
  const waiting = { db: t.db, mailer, writers: { news }, log };
  return lookAtMailQueue(waiting, new AbortController().signal);
};

it('sends nothing that waited in a backup, and logs it', async () => {
  await look();
  const person = await queue();
  // As a copy of the disk from two days ago, put back today.
  const lookedAt = sql`now() - interval '2 days'`;
  const writtenBy = sql`pg_current_xact_id()::xid::text`;
  await t.db.update(mailQueueLook).set({ lookedAt, writtenBy });
  await look();
  expect(mailer.sent).toEqual([]);
  const [row] = await t.db.select().from(mailQueue).where(eq(mailQueue.userId, person));
  expect(row).toMatchObject({ state: 'unsure', failure: 'RESTORED' });
  expect(logged).toMatchObject([{ msg: 'email may not have arrived', reason: 'RESTORED' }]);
  const other = await queue();
  await look();
  expect(mailer.sent).toMatchObject([{ subject: other }]);
});

it('removes what was over long ago, and logs how much', async () => {
  await queue({ state: 'sent', endedAt: new Date(0) });
  logged = [];
  await sweepMailQueue(t.db, log);
  await sweepMailQueue(t.db, log);
  expect(logged).toEqual([{ level: 'info', msg: 'old emails removed from the queue', emails: 1 }]);
  await sweepMailQueue({} as typeof t.db, log);
  expect(logged).toMatchObject([{}, { level: 'error', msg: 'mail queue sweep failed' }]);
});
