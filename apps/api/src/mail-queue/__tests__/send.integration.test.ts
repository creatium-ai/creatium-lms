import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { emailFailed, readJobs, requestRetry, schema, takeEmail } from '@open-lms/db';
import { openTestDb, seedOrganisation, seedPerson, type OpenTestDb } from '@open-lms/db/testing';
import { type LogEntry } from '../../http/request-context.js';
import { trackJob } from '../../jobs/track.js';
import { fakeMailer, noMailer, type Mailer, type MailResult } from '../../mail/mailer.js';
import { EMAILS_PER_ROUND, sendWaiting, type WriteEmail } from '../send.js';
import { lookAtMailQueue, startMailQueue } from '../start.js';

const { mailQueue, mailQueueLook, mailQueueTurn } = schema;
const ADDRESS = 'secret-address@example.test';
let t: OpenTestDb;
let org: string;
let logged: LogEntry[];
const go = new AbortController().signal;

/** The subject is the person, so a test sees whose email it was. */
const write: WriteEmail = (_db, { userId }) =>
  Promise.resolve({ to: ADDRESS, subject: userId, html: 'secret text', text: 'secret text' });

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

/** One thing for each of so many people. */
const queue = async (count = 1): Promise<string[]> => {
  const people = await Promise.all(
    Array.from({ length: count }, () => seedPerson(t.db, org, { status: 'active' })),
  );
  const rows = people.map((userId) => ({ organisationId: org, userId, kind: 'news', key: userId }));
  await t.db.insert(mailQueue).values(rows);
  return people;
};
const rowOf = async (userId: string) =>
  (await t.db.select().from(mailQueue).where(eq(mailQueue.userId, userId)))[0];
const statesOf = async () => (await t.db.select().from(mailQueue)).map(({ state }) => state).sort();
/** All waits are over, those of the emails and the pauses. */
const itIsTime = async () => {
  await t.db.update(mailQueue).set({ sendAt: new Date(0) });
  await t.db.update(mailQueueTurn).set({ pausedUntil: new Date(0) });
};
const queueOf = (mailer: Mailer, news: WriteEmail = write) => ({
  db: t.db,
  mailer,
  writers: { news },
  log: (entry: LogEntry) => void logged.push(entry),
});
const failed = (reason: string, unsure?: true): MailResult => ({
  outcome: 'failed',
  reason,
  ...(unsure && { unsure }),
});

describe('a round of sending', () => {
  it('a job retry leaves an uncertain email alone and sends later eligible mail', async () => {
    const [first, second] = await queue(2);
    const broken = queueOf(fakeMailer(() => failed('DEADLINE', true)));
    const track = trackJob(t.db, 'mail', broken.log);
    await track(() => sendWaiting(broken, go));
    const [job] = await readJobs(t.db);
    expect(job.outcome).toBe('failed');
    expect(await requestRetry(t.db, 'mail', job.runId)).toBe('requested');
    await itIsTime();
    const back = fakeMailer();
    await track(() => sendWaiting(queueOf(back), go), true);
    expect(back.sent).toHaveLength(1);
    const [{ subject }] = back.sent;
    const uncertain = subject === first ? second : first;
    expect(await rowOf(uncertain)).toMatchObject({ state: 'unsure' });
    expect(await rowOf(subject)).toMatchObject({ state: 'sent' });
  });

  it('sends what waits once, and logs no address and no text', async () => {
    const [person] = await queue();
    const mailer = fakeMailer();
    await sendWaiting(queueOf(mailer), go);
    await sendWaiting(queueOf(mailer), go);
    expect(mailer.sent).toMatchObject([{ to: ADDRESS, subject: person, automatic: true }]);
    expect(await rowOf(person)).toMatchObject({ state: 'sent' });
    expect(logged).toEqual([{ level: 'info', msg: 'email sent', kind: 'news', personId: person }]);
  });

  it('is only so long', async () => {
    await queue(EMAILS_PER_ROUND + 5);
    const mailer = fakeMailer();
    await sendWaiting(queueOf(mailer), go);
    expect(mailer.sent).toHaveLength(EMAILS_PER_ROUND);
    await sendWaiting(queueOf(mailer), go);
    expect(mailer.sent).toHaveLength(EMAILS_PER_ROUND + 5);
  });

  it('ends when the mail server cannot be reached, and all of it arrives later', async () => {
    const people = await queue(3);
    const mailer = fakeMailer(() => failed('ECONNECTION'));
    await sendWaiting(queueOf(mailer), go);
    await sendWaiting(queueOf(mailer), go);
    expect(mailer.sent).toHaveLength(1);
    expect(await statesOf()).toEqual(['waiting', 'waiting', 'waiting']);
    const paused = { level: 'error', msg: 'emails paused', reason: 'ECONNECTION', minutes: 1 };
    expect(logged).toContainEqual(paused);
    await itIsTime();
    const back = fakeMailer();
    await sendWaiting(queueOf(back), go);
    expect(back.sent.map(({ subject }) => subject).sort()).toEqual([...people].sort());
  });

  it.each([
    ['is refused', failed('EENVELOPE 550'), 'waiting'],
    ['is asked to come later', failed('EENVELOPE 450'), 'waiting'],
  ])('goes on with the next when one %s', async (_what, result, state) => {
    await queue(2);
    let first: string | undefined;
    const mailer = fakeMailer(({ subject }) => {
      first ??= subject;
      return subject === first ? result : { outcome: 'sent' };
    });
    await sendWaiting(queueOf(mailer), go);
    await sendWaiting(queueOf(mailer), go);
    expect(mailer.sent).toHaveLength(2);
    expect(await rowOf(first ?? '')).toMatchObject({ state });
    expect(await statesOf()).toContain('sent');
  });

  it.each([
    ['never answers', failed('DEADLINE', true), 1, 39],
    ['refuses everybody, as after a daily limit', failed('EENVELOPE 550'), 40, 40],
  ])(
    'goes on later when the mail server %s, and nobody gets two',
    async (_what, result, tried, left) => {
      await queue(40);
      const broken = fakeMailer(() => result);
      await sendWaiting(queueOf(broken), go);
      await sendWaiting(queueOf(broken), go);
      expect(broken.sent).toHaveLength(tried);
      expect((await statesOf()).filter((state) => state === 'waiting')).toHaveLength(left);
      await itIsTime();
      const works = fakeMailer();
      await sendWaiting(queueOf(works), go);
      await sendWaiting(queueOf(works), go);
      const people = works.sent.map(({ subject }) => subject);
      expect(new Set(people).size).toBe(left);
      expect(people).toHaveLength(left);
    },
  );

  it('forgets one with nothing to say, and tries again one that could not be written', async () => {
    const [person] = await queue();
    const mailer = fakeMailer();
    const broken = () => Promise.reject(new Error('no'));
    await sendWaiting(queueOf(mailer, broken), go);
    expect(await rowOf(person)).toMatchObject({ state: 'waiting', failure: 'NOT_WRITTEN' });
    await itIsTime();
    const silent = () => Promise.resolve(undefined);
    await sendWaiting(queueOf(mailer, silent), go);
    expect(await rowOf(person)).toBeUndefined();
    expect(mailer.sent).toEqual([]);
  });

  it('tries again when the mail settings went away meanwhile', async () => {
    const [person] = await queue();
    await sendWaiting(queueOf(noMailer), go);
    expect(await rowOf(person)).toMatchObject({ state: 'waiting', failure: 'NO_MAIL_SERVER' });
  });
});

describe('looking at the queue', () => {
  it('without a mail server waits only so long for one', async () => {
    const [person] = await queue();
    expect(await lookAtMailQueue(queueOf(noMailer), go)).toEqual({ succeeded: 0, failed: 0 });
    expect(await rowOf(person)).toMatchObject({ state: 'waiting', tries: 0 });
    await t.db.update(mailQueue).set({ giveUpAt: new Date(0) });
    await t.db.update(mailQueueTurn).set({ pausedSince: new Date(0) });
    expect(await lookAtMailQueue(queueOf(noMailer), go)).toEqual({ succeeded: 0, failed: 1 });
    const mailer = fakeMailer();
    expect(await lookAtMailQueue(queueOf(mailer), go)).toEqual({ succeeded: 0, failed: 0 });
    expect(mailer.sent).toEqual([]);
    const about = { kind: 'news', personId: person, reason: 'NO_MAIL_SERVER' };
    expect(logged).toEqual([{ level: 'error', msg: 'email given up', ...about }]);
  });

  it('logs what a stopped server had taken', async () => {
    const [person] = await queue();
    await t.db
      .update(mailQueue)
      .set({ state: 'sending', claim: crypto.randomUUID(), sendAt: new Date(0) });
    const [next] = await queue();
    const mailer = fakeMailer();
    expect(await lookAtMailQueue(queueOf(mailer), go)).toEqual({ succeeded: 1, failed: 1 });
    expect(mailer.sent.map((email) => email.subject)).toEqual([next]);
    const about = { kind: 'news', personId: person, reason: 'STOPPED' };
    expect(logged).toEqual([
      { level: 'warn', msg: 'email may not have arrived', ...about },
      { level: 'info', msg: 'email sent', kind: 'news', personId: next },
    ]);
  });

  it('counts an expired grouped retry once after releasing its claim', async () => {
    const [person] = await queue();
    await t.db.insert(mailQueue).values({
      organisationId: org,
      userId: person,
      kind: 'news',
      key: 'second item',
    });
    await t.db.update(mailQueue).set({ tries: 3 });
    const taken = await takeEmail(t.db, { kinds: ['news'] });
    if (!taken) {
      throw new Error('Expected a grouped delivery');
    }
    await emailFailed(t.db, taken, { is: 'later', failure: 'BUSY' });
    const waiting = await t.db.select().from(mailQueue);
    expect(waiting).toHaveLength(2);
    for (const row of waiting) {
      expect(row).toMatchObject({ state: 'waiting', tries: 4, claim: null });
    }
    await t.db.update(mailQueue).set({ giveUpAt: new Date(0) });
    const mailer = fakeMailer();
    expect(await lookAtMailQueue(queueOf(mailer), go)).toEqual({ succeeded: 0, failed: 1 });
    expect(await statesOf()).toEqual(['failed', 'failed']);
    expect(await lookAtMailQueue(queueOf(mailer), go)).toEqual({ succeeded: 0, failed: 0 });
    expect(mailer.sent).toEqual([]);
  });

  it('counts a stopped delivery once for all rows with that claim', async () => {
    const [person] = await queue();
    await t.db.insert(mailQueue).values({
      organisationId: org,
      userId: person,
      kind: 'news',
      key: 'second item',
    });
    const claim = await takeEmail(t.db, { kinds: ['news'] });
    expect(claim?.claim).toEqual(expect.any(String));
    const rows = await t.db.select().from(mailQueue);
    expect(rows).toHaveLength(2);
    expect(rows.map((row) => row.claim)).toEqual([claim?.claim, claim?.claim]);
    await t.db.update(mailQueue).set({ sendAt: new Date(0) });
    const mailer = fakeMailer();
    expect(await lookAtMailQueue(queueOf(mailer), go)).toEqual({ succeeded: 0, failed: 1 });
    expect(await statesOf()).toEqual(['unsure', 'unsure']);
    expect(await lookAtMailQueue(queueOf(mailer), go)).toEqual({ succeeded: 0, failed: 0 });
    expect(mailer.sent).toEqual([]);
  });

  it('counts finished overdue batches if a later update fails', async () => {
    await queue(2);
    const first = await takeEmail(t.db, { kinds: ['news'] });
    const second = await takeEmail(t.db, { kinds: ['news'] });
    expect(first?.claim).toEqual(expect.any(String));
    expect(second?.claim).toEqual(expect.any(String));
    expect(second?.claim).not.toBe(first?.claim);
    await t.db.update(mailQueue).set({ sendAt: new Date(0) });
    const execute = t.db.execute.bind(t.db);
    const broken = vi
      .spyOn(t.db, 'execute')
      .mockImplementationOnce(execute) // Inspect restored mail.
      .mockImplementationOnce(execute) // Take off marks of a missing web address.
      .mockImplementationOnce(execute) // Hold back currently unsendable mail.
      .mockImplementationOnce(execute) // Establish expiration times.
      .mockImplementationOnce(execute) // Finish stopped deliveries.
      .mockRejectedValueOnce(new Error('later overdue update failed'));
    const mailer = fakeMailer();
    try {
      const result = await lookAtMailQueue(queueOf(mailer), go);
      expect(await statesOf()).toEqual(['unsure', 'unsure']);
      expect(result).toEqual({ succeeded: 0, failed: 3 });
    } finally {
      broken.mockRestore();
    }
    expect(await lookAtMailQueue(queueOf(mailer), go)).toEqual({ succeeded: 0, failed: 0 });
    expect(mailer.sent).toEqual([]);
  });

  it('keeps restored mail counts when the overdue sweep fails', async () => {
    await lookAtMailQueue(queueOf(noMailer), go);
    const people = await queue(2);
    await t.db.update(mailQueueLook).set({ lookedAt: new Date(0) });
    const execute = t.db.execute.bind(t.db);
    const broken = vi
      .spyOn(t.db, 'execute')
      .mockImplementationOnce(execute)
      .mockRejectedValueOnce(new Error('overdue sweep failed'));
    const mailer = fakeMailer();
    try {
      const result = await lookAtMailQueue(queueOf(mailer), go);
      expect(await statesOf()).toEqual(['unsure', 'unsure']);
      expect(mailer.sent).toEqual([]);
      expect(result).toEqual({ succeeded: 0, failed: 3 });
      for (const personId of people) {
        expect(logged).toContainEqual({
          level: 'warn',
          msg: 'email may not have arrived',
          personId,
          kind: 'news',
          reason: 'RESTORED',
        });
      }
    } finally {
      broken.mockRestore();
    }
    expect(await lookAtMailQueue(queueOf(mailer), go)).toEqual({ succeeded: 0, failed: 0 });
  });

  it('keeps terminal counts if filling the queue then fails', async () => {
    await queue(2);
    await lookAtMailQueue(queueOf(noMailer), go);
    await t.db.update(mailQueue).set({ giveUpAt: new Date(0) });
    await t.db.update(mailQueueTurn).set({ pausedSince: new Date(0) });
    const broken = { ...queueOf(fakeMailer()), fill: () => Promise.reject(new Error('offline')) };
    expect(await lookAtMailQueue(broken, go)).toEqual({ succeeded: 0, failed: 3 });
    expect(await lookAtMailQueue(queueOf(fakeMailer()), go)).toEqual({ succeeded: 0, failed: 0 });
  });

  it('logs a failure and lives on', async () => {
    const gone = { ...queueOf(fakeMailer()), db: {} as typeof t.db };
    await lookAtMailQueue(gone, go);
    expect(logged).toMatchObject([{ level: 'error', msg: 'mail queue not looked at' }]);
  });

  it('when stopped, ends the email on its way and takes no other', async () => {
    await queue(2);
    let answer: (result: MailResult) => void = () => undefined;
    let asked: () => void = () => undefined;
    const isAsked = new Promise<void>((resolve) => (asked = resolve));
    const mailer: Mailer = {
      configured: true,
      send: () =>
        new Promise((resolve) => {
          answer = resolve;
          asked();
        }),
    };
    const stop = startMailQueue(queueOf(mailer));
    await isAsked;
    const stopped = stop();
    answer({ outcome: 'sent' });
    await stopped;
    expect(await statesOf()).toEqual(['sent', 'waiting']);
  });

  it('counts reminder failures alongside mail sent in the round', async () => {
    const [person] = await queue();
    const mailer = fakeMailer();
    const withReminderFailure = { ...queueOf(mailer), fill: async () => 2 };
    expect(await lookAtMailQueue(withReminderFailure, go)).toEqual({ succeeded: 1, failed: 2 });
    expect(mailer.sent).toMatchObject([{ subject: person }]);
  });
});
