import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  openTestDb,
  seedOrganisation,
  seedPerson,
  type OpenTestDb,
} from '../../__tests__/test-db.js';
import { mailQueue, mailQueueTurn } from '../../schema.js';
import { emailFailed, emailSent, endOverdueEmails, takeEmail, type Failure } from '../index.js';

const KINDS = ['news'];
let t: OpenTestDb;
let org: string;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());
beforeEach(async () => {
  for (const table of [mailQueue, mailQueueTurn]) {
    await t.db.delete(table);
  }
  org = await seedOrganisation(t.db);
});

const queue = async (count: number, organisationId = org): Promise<void> => {
  for (let n = 0; n < count; n += 1) {
    const userId = await seedPerson(t.db, organisationId, { status: 'active' });
    await t.db.insert(mailQueue).values({ organisationId, userId, kind: 'news', key: userId });
  }
};
const take = () => takeEmail(t.db, { kinds: KINDS });
const fail = async (failure: Failure) => emailFailed(t.db, (await take())!, failure);
const minutesGoBy = async (minutes: number) => {
  const ago = sql`make_interval(mins => ${minutes})`;
  const { sendAt, giveUpAt } = mailQueue;
  await t.db
    .update(mailQueue)
    .set({ sendAt: sql`${sendAt} - ${ago}`, giveUpAt: sql`${giveUpAt} - ${ago}` });
  const { pausedUntil, pausedSince } = mailQueueTurn;
  await t.db
    .update(mailQueueTurn)
    .set({ pausedUntil: sql`${pausedUntil} - ${ago}`, pausedSince: sql`${pausedSince} - ${ago}` });
};
/** One server that looks every minute, while the mail server takes all, or fails each time. */
const run = async (minutes: number, how?: Failure): Promise<void> => {
  for (let minute = 0; minute < minutes; minute += 1) {
    await endOverdueEmails(t.db, KINDS);
    for (let n = 0; n < 30; n += 1) {
      const email = await take();
      if (!email) {
        break;
      }
      await (how ? emailFailed(t.db, email, how) : emailSent(t.db, email));
    }
    await minutesGoBy(1);
  }
};
const states = async (): Promise<Record<string, number>> => {
  const rows = await t.db.select().from(mailQueue);
  const counts: Record<string, number> = {};
  for (const { state } of rows) {
    counts[state] = (counts[state] ?? 0) + 1;
  }
  return counts;
};
const companies = async (count: number, emails: number): Promise<void> => {
  for (let n = 0; n < count; n += 1) {
    await queue(emails, await seedOrganisation(t.db));
  }
};

const REFUSED: Failure = { failure: 'EENVELOPE 550', is: 'refused' };
const SILENT: Failure = { failure: 'DEADLINE', is: 'unsure' };
const LATER: Failure = { failure: 'EENVELOPE 451', is: 'later' };
const UNUSABLE: Failure = { failure: 'ECONNECTION', is: 'unusable' };

describe('all sending pauses', () => {
  it.each([UNUSABLE, SILENT])('longer each time, until an email goes out: %j', async (how) => {
    await queue(9);
    const pauses: (number | undefined)[] = [];
    for (const minutes of [1, 5, 15, 60, 60]) {
      pauses.push(await fail(how));
      await minutesGoBy(minutes - 1);
      expect(await take()).toBeUndefined();
      await minutesGoBy(1);
    }
    expect(pauses).toEqual([1, 5, 15, 60, 60]);
    await emailSent(t.db, (await take())!);
    expect(await fail(how)).toBe(1);
  });

  it('once for what several servers had on its way', async () => {
    await queue(3);
    const [one, two] = [(await take())!, (await take())!];
    expect(await emailFailed(t.db, one, SILENT)).toBe(1);
    expect(await emailFailed(t.db, two, SILENT)).toBeUndefined();
  });

  it('but not for an email that is refused, or is to come later', async () => {
    await queue(8);
    for (const how of [REFUSED, REFUSED, REFUSED, LATER, LATER, LATER, LATER]) {
      expect(await fail(how)).toBeUndefined();
    }
    expect(await take()).toBeDefined();
  });
});

describe('an email that is refused', () => {
  it('is tried again after 1, 4, 12 and 24 hours, and then has failed', async () => {
    await queue(1);
    for (const hours of [1, 4, 12, 24]) {
      await fail(REFUSED);
      await minutesGoBy(hours * 60 - 1);
      expect(await endOverdueEmails(t.db, KINDS)).toEqual([]);
      expect(await take()).toBeUndefined();
      await minutesGoBy(1);
    }
    await fail(REFUSED);
    const [row] = await t.db.select().from(mailQueue);
    expect(row).toMatchObject({ state: 'failed', failure: 'EENVELOPE 550', refusals: 5 });
    expect(row.endedAt).not.toBeNull();
  });

  it('has all its tries also after the mail server could not be used', async () => {
    await queue(1);
    for (const minutes of [1, 5, 15, 60]) {
      await fail(UNUSABLE);
      await minutesGoBy(minutes);
    }
    await fail(REFUSED);
    expect(await states()).toEqual({ waiting: 1 });
  });

  it('does not delay other companies', async () => {
    await queue(60);
    const other = await seedOrganisation(t.db);
    await queue(20, other);
    for (let email = await take(); email; email = await take()) {
      await (email.organisationId === org
        ? emailFailed(t.db, email, REFUSED)
        : emailSent(t.db, email));
    }
    expect(await states()).toEqual({ waiting: 60, sent: 20 });
    const theirs = await t.db.select().from(mailQueue).where(eq(mailQueue.organisationId, other));
    expect(theirs.every(({ state }) => state === 'sent')).toBe(true);
  });
});

describe('a mail server that has a bad time, with forty companies', { timeout: 120_000 }, () => {
  it('refuses everybody for an hour: everyone gets their email', async () => {
    await companies(40, 2);
    await run(60, REFUSED);
    expect(await states()).toEqual({ waiting: 80 });
    await run(10);
    expect(await states()).toEqual({ sent: 80 });
  });

  it('refuses all at the same moment: everyone gets their email', async () => {
    await companies(30, 1);
    const onTheirWay = [];
    for (let email = await take(); email; email = await take()) {
      onTheirWay.push(email);
    }
    await Promise.all(onTheirWay.map((email) => emailFailed(t.db, email, REFUSED)));
    await minutesGoBy(60);
    await run(2);
    expect(await states()).toEqual({ sent: 30 });
  });

  it('never answers for an hour: only a handful may not have arrived', async () => {
    await companies(40, 3);
    await run(60, SILENT);
    expect(await states()).toEqual({ unsure: 4, waiting: 116 });
    await run(60);
    expect(await states()).toEqual({ unsure: 4, sent: 116 });
  });

  it.each([6, 24])(
    'refuses everybody for %i hours, as after a daily limit: everyone gets their email',
    async (hours) => {
      await companies(5, 2);
      await run(hours * 60, REFUSED);
      expect(await states()).toEqual({ waiting: 10 });
      await run(18 * 60);
      expect(await states()).toEqual({ sent: 10 });
    },
  );

  it('refuses everybody for two days: those have failed, and new ones go out', async () => {
    await companies(2, 2);
    await run(48 * 60, REFUSED);
    expect(await states()).toEqual({ failed: 4 });
    await queue(3);
    await run(1);
    expect(await states()).toEqual({ failed: 4, sent: 3 });
  });
});
