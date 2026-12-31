import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { OWN_SIGN_IN, schema } from '@open-lms/db';
import { openTestDb, seedOrganisation, seedPerson, type OpenTestDb } from '@open-lms/db/testing';
import { type LogEntry } from '../../http/request-context.js';
import { fakeMailer, noMailer, type Mailer, type MailResult } from '../../mail/mailer.js';
import { type MailQueue, type WriteEmail } from '../send.js';
import { lookAtMailQueue } from '../start.js';

// `news` needs a link. An email about a sign-in does not, and goes out without a web address.
const { mailQueue, mailQueueLook, mailQueueTurn } = schema;
let t: OpenTestDb;
let org: string;
let logged: LogEntry[];

const write: WriteEmail = (_db, { kind }) =>
  Promise.resolve({ to: 'somebody@example.test', subject: kind, html: '', text: '' });

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());
beforeEach(async () => {
  for (const table of [mailQueue, mailQueueLook, mailQueueTurn, schema.backgroundJobs]) {
    await t.db.delete(table);
  }
  logged = [];
  org = await seedOrganisation(t.db);
});

type Values = Partial<typeof mailQueue.$inferInsert>;
let keys = 0;
const add = async (kind: string, values: Values = {}): Promise<string> => {
  const userId = values.userId ?? (await seedPerson(t.db, org, { status: 'active' }));
  const row = { organisationId: org, kind, key: `${++keys}`, ...values, userId };
  const [{ id }] = await t.db.insert(mailQueue).values(row).returning({ id: mailQueue.id });
  return id;
};
const rowOf = async (id: string) =>
  (await t.db.select().from(mailQueue).where(eq(mailQueue.id, id)))[0];
const log = (entry: LogEntry) => void logged.push(entry);
const look = (
  mailer: Mailer,
  server: Pick<MailQueue, 'writers' | 'needLinks'>,
  stopping = new AbortController().signal,
) => lookAtMailQueue({ db: t.db, mailer, log, ...server }, stopping);
const lookWithout = (mailer: Mailer) =>
  look(mailer, { writers: { [OWN_SIGN_IN]: write }, needLinks: ['news'] });
const lookWith = (mailer: Mailer, stopping?: AbortSignal) =>
  look(mailer, { writers: { [OWN_SIGN_IN]: write, news: write } }, stopping);

const hoursGoBy = async (hours: number) => {
  const ago = (column: unknown) =>
    sql`${column} - make_interval(mins => ${Math.round(hours * 60)}::int)`;
  const { sendAt, giveUpAt } = mailQueue;
  await t.db.update(mailQueue).set({ sendAt: ago(sendAt), giveUpAt: ago(giveUpAt) });
  const { pausedUntil, pausedSince } = mailQueueTurn;
  await t.db
    .update(mailQueueTurn)
    .set({ pausedUntil: ago(pausedUntil), pausedSince: ago(pausedSince) });
};
const failing = (reason: string) => fakeMailer((): MailResult => ({ outcome: 'failed', reason }));
const down = failing('ECONNECTION');

it('has failed after twelve hours, however many emails about a sign-in go out', async () => {
  const news = await add('news');
  const mailer = fakeMailer();
  for (let look = 0; look < 3; look += 1) {
    expect(await rowOf(news)).toMatchObject({ state: 'waiting' });
    await add(OWN_SIGN_IN);
    await lookWithout(mailer);
    await hoursGoBy(6.5);
  }
  expect(await rowOf(news)).toMatchObject({ state: 'failed', failure: 'NO_WEB_ADDRESS' });
  const about = { kind: 'news', reason: 'NO_WEB_ADDRESS' };
  expect(logged).toContainEqual(expect.objectContaining({ msg: 'email given up', ...about }));
  await lookWith(mailer);
  expect(mailer.sent.map(({ subject }) => subject)).toEqual(Array(3).fill(OWN_SIGN_IN));
});

it('counts as one failure for all that one email had tried to tell', async () => {
  const userId = await seedPerson(t.db, org, { status: 'active' });
  const rows = [await add('news', { userId }), await add('news', { userId })];
  await lookWith(failing('EENVELOPE 451'));
  await hoursGoBy(1);
  expect(await lookWithout(fakeMailer())).toEqual({ succeeded: 0, failed: 0 });
  await hoursGoBy(12.5);
  expect(await lookWithout(fakeMailer())).toEqual({ succeeded: 0, failed: 1 });
  for (const id of rows) {
    expect(await rowOf(id)).toMatchObject({ state: 'failed', failure: 'NO_WEB_ADDRESS' });
  }
  expect(await lookWithout(fakeMailer())).toEqual({ succeeded: 0, failed: 0 });
});

it('goes out when the address is back within twelve hours', async () => {
  const news = await add('news');
  const mailer = fakeMailer();
  await lookWithout(mailer);
  await hoursGoBy(11);
  await lookWithout(mailer);
  expect(await rowOf(news)).toMatchObject({ state: 'waiting', failure: 'NO_WEB_ADDRESS' });
  await lookWith(mailer);
  expect(mailer.sent).toMatchObject([{ subject: 'news' }]);
  expect(await rowOf(news)).toMatchObject({ state: 'sent', failure: null });
});

it('gives twelve hours from when the address went, also to one that was tried long ago', async () => {
  const long = new Date(0);
  const once = await add('news', { tries: 1, giveUpAt: long, sendAt: long, failure: 'ESOCKET' });
  const often = await add('news', { tries: 4, giveUpAt: long, sendAt: long, failure: 'ESOCKET' });
  await lookWithout(fakeMailer());
  // As on any server: that one had its hours and all its tries.
  expect(await rowOf(often)).toMatchObject({ state: 'failed', failure: 'ESOCKET' });
  await hoursGoBy(11.5);
  await lookWithout(fakeMailer());
  expect(await rowOf(once)).toMatchObject({ state: 'waiting' });
  await hoursGoBy(1);
  await lookWithout(fakeMailer());
  expect(await rowOf(once)).toMatchObject({ state: 'failed', failure: 'NO_WEB_ADDRESS' });
});

it('counts the hours that the mail server was down before', async () => {
  const news = await add('news');
  await lookWith(noMailer);
  await hoursGoBy(11);
  await lookWithout(noMailer);
  expect(await rowOf(news)).toMatchObject({ state: 'waiting' });
  await hoursGoBy(1.5);
  await lookWithout(noMailer);
  expect(await rowOf(news)).toMatchObject({ state: 'failed' });
});

it('does not count as a pause for an email about a sign-in', async () => {
  const userId = await seedPerson(t.db, org, { status: 'active' });
  await add(OWN_SIGN_IN, { userId });
  // Refused, so the next change waits behind it for longer than twelve hours, and is not lost.
  await lookWithout(failing('EENVELOPE 550'));
  const next = await add(OWN_SIGN_IN, { userId });
  await lookWithout(down);
  await hoursGoBy(0.9);
  for (const refused of [failing('EENVELOPE 550'), failing('EENVELOPE 550'), down]) {
    await lookWithout(refused);
    await hoursGoBy(6.5);
  }
  expect(await rowOf(next)).toMatchObject({ state: 'waiting', tries: 0, giveUpAt: null });
});

it('lets an email about a sign-in fail after a pause of twelve hours of its own', async () => {
  await lookWithout(fakeMailer());
  await hoursGoBy(48);
  const change = await add(OWN_SIGN_IN);
  await lookWithout(down);
  await hoursGoBy(11.5);
  await lookWithout(down);
  expect(await rowOf(change)).toMatchObject({ state: 'waiting', failure: 'ECONNECTION' });
  await hoursGoBy(1);
  await lookWithout(down);
  expect(await rowOf(change)).toMatchObject({ state: 'failed', failure: 'ECONNECTION' });
});

it('loses nothing while another server has the address and is at work', async () => {
  const news = await add('news');
  // Its round is over before it gets to this email, as behind many others.
  const stopped = AbortSignal.abort();
  for (let hour = 0; hour < 30; hour += 1) {
    await lookWithout(fakeMailer());
    expect(await rowOf(news)).toMatchObject({ state: 'waiting', failure: 'NO_WEB_ADDRESS' });
    await lookWith(fakeMailer(), stopped);
    expect(await rowOf(news)).toMatchObject({ state: 'waiting', failure: null });
    await hoursGoBy(1);
  }
  await lookWith(fakeMailer());
  expect(await rowOf(news)).toMatchObject({ state: 'sent' });
});

it('keeps its hours when the address is back while the mail server is down', async () => {
  const news = await add('news');
  await lookWithout(fakeMailer());
  await hoursGoBy(10);
  await add(OWN_SIGN_IN);
  await lookWithout(down);
  await lookWith(down);
  await hoursGoBy(2.5);
  await lookWith(down);
  expect(await rowOf(news)).toMatchObject({ state: 'failed', failure: 'NO_WEB_ADDRESS' });
});

it('ends after twelve hours when the mail server is down for all servers', async () => {
  const news = await add('news', { sendAt: new Date(0) });
  const ended: number[] = [];
  for (let hour = 0; hour < 15; hour += 1) {
    await lookWithout(down);
    await lookWith(down);
    if ((await rowOf(news)).state === 'failed') {
      ended.push(hour);
    }
    await hoursGoBy(1.01);
  }
  expect(ended[0]).toBe(12);
});
