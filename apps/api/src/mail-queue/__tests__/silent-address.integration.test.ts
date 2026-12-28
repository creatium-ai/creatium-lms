import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { schema } from '@open-lms/db';
import { openTestDb, seedOrganisation, seedPerson, type OpenTestDb } from '@open-lms/db/testing';
import { type LogEntry } from '../../http/request-context.js';
import { startCatcher } from '../../mail/__tests__/catcher.js';
import { fakeMailer, type FakeMailer, type Mailer, type MailResult } from '../../mail/mailer.js';
import { smtpMailer } from '../../mail/smtp.js';
import { sendWaiting, type WriteEmail } from '../send.js';
import { lookAtMailQueue } from '../start.js';

const { mailQueue, mailQueueTurn } = schema;
const SILENT: MailResult = { outcome: 'failed', reason: 'DEADLINE' };
const SENT: MailResult = { outcome: 'sent' };
const go = new AbortController().signal;

let t: OpenTestDb;
let org: string;
let logged: LogEntry[];

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());
beforeEach(async () => {
  await t.db.delete(mailQueue);
  await t.db.delete(mailQueueTurn);
  logged = [];
  org = await seedOrganisation(t.db);
});

/** One email for one new person, ready since so many minutes: the longest waits goes first. */
async function queue(minutes = 1): Promise<string> {
  const userId = await seedPerson(t.db, org, { status: 'active' });
  const sendAt = sql`now() - make_interval(mins => ${minutes})`;
  const row = { organisationId: org, userId, kind: 'news', key: userId, sendAt };
  await t.db.insert(mailQueue).values(row);
  return userId;
}
const write: WriteEmail = (_db, { userId }) =>
  Promise.resolve({ to: `${userId}@example.test`, subject: userId, html: 'x', text: 'x' });
const queueOf = (mailer: Mailer) => ({
  ...{ db: t.db, mailer, writers: { news: write } },
  log: (entry: LogEntry) => void logged.push(entry),
});
/** Rounds of one API server, which keeps its queue from one to the next. */
const serverWith = (mailer: Mailer) => {
  const kept = queueOf(mailer);
  return () => sendWaiting(kept, go);
};
const rowOf = async (userId: string) =>
  (await t.db.select().from(mailQueue).where(eq(mailQueue.userId, userId)))[0];
const askedFor = ({ sent }: FakeMailer) => sent.map(({ subject }) => subject);
const pauses = () => logged.filter(({ msg }) => msg === 'emails paused');
const emailIsDue = () => t.db.update(mailQueue).set({ sendAt: new Date(0) });
const pauseIsOver = () => t.db.update(mailQueueTurn).set({ pausedUntil: new Date(0) });

describe('one address the mail server never answers for', () => {
  it('holds up its own email only', async () => {
    const silent = await queue(9);
    const others = [await queue(), await queue(), await queue()];
    const mailer = fakeMailer(({ subject }) => (subject === silent ? SILENT : SENT));

    await serverWith(mailer)();

    expect(askedFor(mailer)).toHaveLength(4);
    for (const other of others) {
      expect(await rowOf(other)).toMatchObject({ state: 'sent' });
    }
    expect(await rowOf(silent)).toMatchObject({ state: 'waiting', failure: 'DEADLINE', tries: 1 });
    expect(pauses()).toEqual([]);
  });

  it('is asked for less and less often, and is given up like one that is asked to wait', async () => {
    const silent = await queue();
    const mailer = fakeMailer(() => SILENT);
    const round = serverWith(mailer);
    const waits: number[] = [];
    for (let tries = 0; tries < 5; tries += 1) {
      await round();
      const { sendAt } = await rowOf(silent);
      waits.push(Math.round((sendAt.getTime() - Date.now()) / 60_000));
      await round();
      expect(mailer.sent).toHaveLength(tries + 1);
      await emailIsDue();
    }
    expect(waits).toEqual([1, 5, 15, 60, 60]);
    expect(pauses()).toEqual([]);

    await t.db.update(mailQueue).set({ giveUpAt: new Date(0) });
    await lookAtMailQueue(queueOf(mailer), go);
    expect(await rowOf(silent)).toMatchObject({ state: 'failed', failure: 'DEADLINE' });
    expect(mailer.sent).toHaveLength(5);
  });

  it.each<[string, MailResult]>([
    ['took', SENT],
    ['refused', { outcome: 'failed', reason: 'EENVELOPE 550' }],
    ['put off', { outcome: 'failed', reason: 'EENVELOPE 450' }],
  ])(
    'does not add up with another one when the server %s one in between',
    async (_what, result) => {
      const [first, between, last] = [await queue(9), await queue(8), await queue(7)];
      const mailer = fakeMailer(({ subject }) => (subject === between ? result : SILENT));

      await serverWith(mailer)();

      expect(askedFor(mailer)).toEqual([first, between, last]);
      expect(pauses()).toEqual([]);
    },
  );
});

describe('a mail server that answers nobody', () => {
  it('pauses everybody after the second email of a round', async () => {
    const people = [await queue(), await queue(), await queue(), await queue()];
    const mailer = fakeMailer(() => SILENT);

    const round = serverWith(mailer);
    await round();
    await round();

    expect(mailer.sent).toHaveLength(2);
    expect(pauses()).toMatchObject([{ reason: 'DEADLINE', minutes: 1 }]);
    const rows = await Promise.all(people.map(rowOf));
    expect(rows.map(({ state }) => state)).toEqual(Array(4).fill('waiting'));
  });

  it('pauses also when each round has one email only', async () => {
    const mailer = fakeMailer(() => SILENT);
    const round = serverWith(mailer);
    await queue();
    await round();
    expect(pauses()).toEqual([]);

    await queue();
    await round();
    expect(pauses()).toHaveLength(1);

    const third = await queue();
    await round();
    expect(askedFor(mailer)).not.toContain(third);
  });

  it('pauses for longer each time, after one more try', async () => {
    const mailer = fakeMailer(() => SILENT);
    const round = serverWith(mailer);
    for (let n = 0; n < 5; n += 1) {
      await queue();
    }
    for (let n = 0; n < 3; n += 1) {
      await round();
      await pauseIsOver();
    }
    expect(mailer.sent).toHaveLength(4);
    expect(pauses().map(({ minutes }) => minutes)).toEqual([1, 5, 15]);
  });

  it('is found out by each API server for itself, and pauses them all', async () => {
    const people = [await queue(), await queue(), await queue(), await queue(), await queue()];
    const [one, other] = [fakeMailer(() => SILENT), fakeMailer(() => SILENT)];

    await serverWith(one)();
    await serverWith(other)();

    expect(one.sent).toHaveLength(2);
    expect(other.sent).toEqual([]);
    expect(pauses()).toHaveLength(1);
    const rows = await Promise.all(people.map(rowOf));
    expect(rows.filter(({ tries }) => tries === 0)).toHaveLength(3);
  });
});

describe('an email that was handed over and never answered', () => {
  it('pauses everybody at once and is not sent again', async () => {
    const first = await queue(9);
    await queue();
    const mailer = fakeMailer(() => ({ ...SILENT, unsure: true }) as MailResult);

    await serverWith(mailer)();
    expect(mailer.sent).toHaveLength(1);
    expect(pauses()).toHaveLength(1);
    expect(await rowOf(first)).toMatchObject({ state: 'unsure' });

    await emailIsDue();
    await pauseIsOver();
    const works = fakeMailer();
    await serverWith(works)();
    expect(askedFor(works)).not.toContain(first);
  });
});

it('sends to the others over a real connection that hangs for one address', async () => {
  const silent = await queue(9);
  const others = [await queue(), await queue()];
  const catcher = await startCatcher(0, {
    onRcptTo: ({ address }, _session, done) => {
      if (!address.startsWith(silent)) {
        done();
      }
    },
  });
  const from = 'no-reply@lms.test';
  const mailer = smtpMailer({ host: '127.0.0.1', port: catcher.port, secure: false, from }, 1500);
  try {
    await serverWith(mailer)();
    expect(catcher.mails.map(({ subject }) => subject).sort()).toEqual([...others].sort());
    expect(await rowOf(silent)).toMatchObject({ state: 'waiting', failure: 'DEADLINE' });
    expect(pauses()).toEqual([]);
  } finally {
    mailer.close();
    await catcher.close();
  }
});
