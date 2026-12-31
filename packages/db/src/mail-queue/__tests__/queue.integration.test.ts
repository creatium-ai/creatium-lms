import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  dropEmail,
  emailFailed,
  emailNotWritten,
  emailSent,
  endOverdueEmails,
  noteNoMailServer,
  putBackEmails,
  removeOldEmails,
  takeEmail,
  type Failure,
  type TakenEmail,
} from '../index.js';
import { courses, mailQueue, mailQueueTurn, organisations, users } from '../../schema.js';
import { seedCourse } from '../../__tests__/course-seeds.js';
import {
  openTestDb,
  seedOrganisation,
  seedPerson,
  type OpenTestDb,
} from '../../__tests__/test-db.js';

const KIND = 'news';
const KINDS = [KIND];
let t: OpenTestDb;
let org: string;
let someone: string;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());
beforeEach(async () => {
  await t.db.delete(mailQueue);
  await t.db.delete(mailQueueTurn);
  org = await seedOrganisation(t.db);
  someone = await seedPerson(t.db, org, { status: 'active' });
});

type Values = Partial<typeof mailQueue.$inferInsert>;
const queue = async (values: Values = {}): Promise<string> => {
  const row = { organisationId: org, userId: someone, kind: KIND, key: crypto.randomUUID() };
  const [{ id }] = await t.db
    .insert(mailQueue)
    .values({ ...row, ...values })
    .returning();
  return id;
};
const take = (retries = false) => takeEmail(t.db, { kinds: KINDS, retries });
const taken = async (): Promise<TakenEmail> => {
  const email = await take();
  expect(email).toBeDefined();
  return email!;
};
const rowOf = async (id: string) =>
  (await t.db.select().from(mailQueue).where(eq(mailQueue.id, id)))[0];
const set = (id: string, values: Record<string, unknown>) =>
  t.db.update(mailQueue).set(values).where(eq(mailQueue.id, id));
const deactivate = (deactivatedAt: Date | null) =>
  t.db
    .update(users)
    .set({ status: deactivatedAt ? 'deactivated' : 'active', deactivatedAt })
    .where(eq(users.id, someone));
const later = (failure: string): Failure => ({ failure, is: 'later' });
const inMinutes = (minutes: number) => new Date(Date.now() + minutes * 60_000);
/** How far from now a time of the row is, in whole minutes. */
const minutesTo = (time: Date | null): number =>
  Math.round(((time?.getTime() ?? NaN) - Date.now()) / 60_000);

it('holds the same thing only once for a company', async () => {
  await queue({ key: 'the same' });
  const other = await seedOrganisation(t.db);
  const person = await seedPerson(t.db, other, { status: 'active' });
  await queue({ key: 'the same', organisationId: other, userId: person });
  await expect(queue({ key: 'the same' })).rejects.toThrow();
});

describe('taking an email', () => {
  it('gives it to one server only, with a claim', async () => {
    const id = await queue();
    const email = await taken();
    expect(email).toEqual({
      claim: expect.any(String) as string,
      organisationId: org,
      userId: someone,
      kind: KIND,
    });
    expect(await take()).toBeUndefined();
    expect(await rowOf(id)).toMatchObject({ state: 'sending', claim: email.claim });
  });

  it('takes all that waits for the person, also what came later, and nothing else', async () => {
    const together = [await queue(), await queue(), await queue({ sendAt: inMinutes(9) })];
    const others = [
      await queue({ kind: 'other' }),
      await queue({ userId: await seedPerson(t.db, org, { status: 'active' }) }),
      await queue({ state: 'sent', endedAt: new Date() }),
    ];
    const { claim } = await taken();
    const claims = await Promise.all([...together, ...others].map(rowOf));
    expect(claims.map((row) => row.claim === claim)).toEqual([
      ...[true, true, true],
      ...[false, false, false],
    ]);
  });

  it('leaves one that was refused until its next try, although a new one goes out', async () => {
    const refused = await queue();
    await emailFailed(t.db, await taken(), { failure: 'EENVELOPE 550', is: 'refused' });
    const before = await rowOf(refused);
    const fresh = await queue();
    const { claim } = await taken();
    expect(await rowOf(fresh)).toMatchObject({ claim });
    expect(await rowOf(refused)).toEqual(before);
    expect(before).toMatchObject({ state: 'waiting', tries: 1, refusals: 1 });
    expect(minutesTo(before.sendAt)).toBe(60);
  });

  it('takes one that was refused together with a new one once its next try is due', async () => {
    const ids = [await queue({ tries: 1, refusals: 1, sendAt: inMinutes(-1) }), await queue()];
    const { claim } = await taken();
    expect(await Promise.all(ids.map(rowOf))).toMatchObject([{ claim }, { claim }]);
  });

  it.each(['sent', 'failed', 'given up on'])(
    'leaves a next try while another one goes to that person, until it is %s',
    async (how) => {
      const retry = await queue({ tries: 1, sendAt: inMinutes(1) });
      const fresh = await queue();
      const first = await taken();
      await set(retry, { sendAt: inMinutes(-1) });
      const newer = await queue();
      expect(await take(true)).toBeUndefined();
      // Other people and other kinds do not wait for it.
      await queue({ userId: await seedPerson(t.db, org, { status: 'active' }) });
      await queue({ kind: 'other' });
      expect(await take()).toBeDefined();
      expect(await takeEmail(t.db, { kinds: ['other'] })).toBeDefined();
      if (how === 'sent') {
        await emailSent(t.db, first);
      } else if (how === 'failed') {
        await emailFailed(t.db, first, later('ETIMEDOUT'));
      } else {
        await set(fresh, { sendAt: inMinutes(-1) });
        await endOverdueEmails(t.db, KINDS);
      }
      const { claim } = await taken();
      expect(await Promise.all([retry, newer].map(rowOf))).toMatchObject([{ claim }, { claim }]);
      expect((await rowOf(fresh)).claim).not.toBe(claim);
    },
  );

  it('leaves one for somebody who is deactivated, until they are activated again', async () => {
    await queue();
    await deactivate(new Date());
    for (const source of ['manual', 'scim'] as const) {
      await t.db.update(users).set({ source }).where(eq(users.id, someone));
      expect(await take()).toBeUndefined();
    }
    await deactivate(null);
    expect(await take()).toBeDefined();
  });

  it('leaves one that is for later, of a closed company, or of a kind it does not know', async () => {
    await queue({ sendAt: inMinutes(1) });
    await queue({ kind: 'of a newer server' });
    expect(await take()).toBeUndefined();
    await queue();
    await t.db.update(organisations).set({ closedAt: new Date() });
    expect(await take()).toBeUndefined();
    await t.db.update(organisations).set({ closedAt: null });
    expect(await take()).toBeDefined();
  });

  it('lets companies take turns, whichever server takes the next one', async () => {
    const companies = [org];
    for (let n = 0; n < 39; n += 1) {
      companies.push(await seedOrganisation(t.db));
    }
    for (const organisationId of [...companies, ...companies]) {
      const userId = await seedPerson(t.db, organisationId, { status: 'active' });
      await queue({ organisationId, userId });
    }
    const turns: string[] = [];
    for (let turn = 0; turn < 80; turn += 1) {
      turns.push((await taken()).organisationId);
    }
    expect(new Set(turns.slice(0, 40))).toEqual(new Set(companies));
    expect(new Set(turns.slice(40))).toEqual(new Set(companies));
  });

  it('gives one that failed before its turn, although many others wait for longer', async () => {
    const id = await queue({ tries: 1, sendAt: inMinutes(-1) });
    for (let n = 0; n < 5; n += 1) {
      const userId = await seedPerson(t.db, org, { status: 'active' });
      await queue({ userId, sendAt: inMinutes(-60) });
    }
    expect((await take(false))?.userId).not.toBe(someone);
    expect((await take(true))?.userId).toBe(someone);
    expect(await rowOf(id)).toMatchObject({ state: 'sending' });
    expect(await take(true)).toBeDefined();
  });
});

describe('what may not be sent any more once it was taken', () => {
  const changes: [string, () => Promise<unknown>, () => Promise<unknown>][] = [
    ['the person is deactivated', () => deactivate(new Date()), () => deactivate(null)],
    [
      'the company is closed',
      () => t.db.update(organisations).set({ closedAt: new Date() }),
      () => t.db.update(organisations).set({ closedAt: null }),
    ],
  ];
  it.each(changes)('waits again when %s, and goes out after all', async (_what, change, undo) => {
    const id = await queue();
    const first = await taken();
    await change();
    await putBackEmails(t.db, first);
    // The server that took it has nothing left of it, whatever it writes down.
    await dropEmail(t.db, first);
    await emailSent(t.db, first);
    expect(await rowOf(id)).toMatchObject({ state: 'waiting', held: true, giveUpAt: null });
    expect(await endOverdueEmails(t.db, KINDS)).toEqual([]);
    expect(await take()).toBeUndefined();
    await undo();
    await endOverdueEmails(t.db, KINDS);
    expect(await take()).toMatchObject({ userId: someone });
  });

  it('waits again when its course is not published, and the rest of the email goes out', async () => {
    const [one, other] = [await seedCourse(t.db, org), await seedCourse(t.db, org)];
    const [gone, stays] = [await queue({ courseId: one }), await queue({ courseId: other })];
    const email = await taken();
    await t.db.update(courses).set({ published: false }).where(eq(courses.id, one));
    await putBackEmails(t.db, email);
    await emailSent(t.db, email);
    expect(await rowOf(stays)).toMatchObject({ state: 'sent' });
    expect(await rowOf(gone)).toMatchObject({ state: 'waiting', held: true, claim: null });
  });
});

describe('how it went', () => {
  it('is written down for all it said, and none is taken again', async () => {
    const ids = [await queue(), await queue()];
    await emailSent(t.db, await taken());
    for (const id of ids) {
      expect(await rowOf(id)).toMatchObject({ state: 'sent', tries: 1, failure: null });
    }
    expect(await take()).toBeUndefined();
  });

  it('after a failure it waits longer each time, for twelve hours from the first try', async () => {
    const id = await queue();
    const waits: number[] = [];
    for (let turn = 0; turn < 5; turn += 1) {
      await set(id, { sendAt: sql`now() - interval '1 second'` });
      await emailFailed(t.db, await taken(), later('EENVELOPE 451'));
      waits.push(minutesTo((await rowOf(id)).sendAt));
    }
    expect(waits).toEqual([1, 5, 15, 60, 60]);
    const row = await rowOf(id);
    expect(row).toMatchObject({
      state: 'waiting',
      tries: 5,
      failure: 'EENVELOPE 451',
      claim: null,
    });
    expect(minutesTo(row.giveUpAt)).toBe(12 * 60);
    await set(id, { giveUpAt: inMinutes(3) });
    await set(id, { sendAt: new Date(0) });
    await taken();
    expect(minutesTo((await rowOf(id)).giveUpAt)).toBe(3);
  });

  it('keeps a short code only', async () => {
    await queue();
    const words = '550 no such user ana@example.test';
    await expect(emailFailed(t.db, await taken(), later(words))).rejects.toThrow();
  });

  it('one with nothing to say is gone', async () => {
    const id = await queue();
    await dropEmail(t.db, await taken());
    expect(await rowOf(id)).toBeUndefined();
  });

  it('is not believed from a server that lost it', async () => {
    const id = await queue();
    const first = await taken();
    await emailNotWritten(t.db, first);
    await set(id, { sendAt: new Date(0) });
    await taken();
    await emailSent(t.db, first);
    expect(await rowOf(id)).toMatchObject({ state: 'sending' });
  });
});

describe('emails nobody sends any more', () => {
  it('are unsure when the server stopped in the middle, until it says so after all', async () => {
    const id = await queue();
    const email = await taken();
    expect(await endOverdueEmails(t.db, KINDS)).toEqual([]);
    await set(id, { sendAt: new Date(0) });
    const ended = {
      id,
      userId: someone,
      kind: KIND,
      state: 'unsure',
      failure: 'STOPPED',
      claim: email.claim,
    };
    expect(await endOverdueEmails(t.db, KINDS)).toEqual([ended]);
    expect(await take()).toBeUndefined();
    await emailFailed(t.db, email, later('EENVELOPE 451'));
    expect(await rowOf(id)).toMatchObject({ state: 'waiting', endedAt: null });
  });

  const over = () => endOverdueEmails(t.db, KINDS);

  it('have failed after twelve hours and several tries, with the last reason', async () => {
    const values = { giveUpAt: new Date(0), failure: 'EENVELOPE 451' };
    const id = await queue({ ...values, tries: 4 });
    const behindMany = await queue({ ...values, tries: 1 });
    const fresh = await queue({ createdAt: new Date(0) });
    expect(await over()).toMatchObject([{ id, state: 'failed', failure: 'EENVELOPE 451' }]);
    for (const left of [behindMany, fresh]) {
      expect(await rowOf(left)).toMatchObject({ state: 'waiting' });
    }
  });

  it('have failed after twelve hours without a mail server, tried or not', async () => {
    const [due, notYet] = [await queue(), await queue({ sendAt: inMinutes(5) })];
    await noteNoMailServer(t.db);
    await over();
    const row = await rowOf(due);
    expect(row).toMatchObject({ state: 'waiting', tries: 0, failure: 'NO_MAIL_SERVER' });
    expect(minutesTo(row.giveUpAt)).toBe(12 * 60);
    expect(await rowOf(notYet)).toMatchObject({ giveUpAt: null });
    await noteNoMailServer(t.db);
    await over();
    expect((await rowOf(due)).giveUpAt).toEqual(row.giveUpAt);

    await set(due, { giveUpAt: new Date(0) });
    expect(await over()).toEqual([]);
    await t.db.update(mailQueueTurn).set({ pausedSince: inMinutes(-12 * 60 - 1) });
    expect(await over()).toMatchObject([{ id: due, state: 'failed' }]);
  });

  it('do not count what may not be sent yet: that is held, and all of it starts later', async () => {
    const courseId = await seedCourse(t.db, org, { published: false });
    const id = await queue({ courseId, giveUpAt: new Date(0), tries: 9, failure: 'ESOCKET' });
    const publish = (published: boolean) => t.db.update(courses).set({ published });
    await noteNoMailServer(t.db);
    for (let round = 0; round < 2; round += 1) {
      expect(await over()).toEqual([]);
      const fresh = { state: 'waiting', giveUpAt: null, tries: 0, failure: null };
      expect(await rowOf(id)).toMatchObject({ ...fresh, held: true });
    }
    await publish(true);
    expect(await over()).toEqual([]);
    const row = await rowOf(id);
    expect(row).toMatchObject({ held: false });
    expect(minutesTo(row.giveUpAt)).toBe(12 * 60);
    expect(await take()).toMatchObject({ userId: someone });
  });

  it('are those of a company that is closed for a day', async () => {
    const id = await queue();
    const close = (closedAt: Date | null) =>
      t.db.update(organisations).set({ closedAt }).where(eq(organisations.id, org));
    await close(inMinutes(-23 * 60));
    expect(await over()).toEqual([]);
    await close(inMinutes(-25 * 60));
    expect(await over()).toMatchObject([{ id, state: 'failed', failure: 'CLOSED' }]);
    await close(null);
    expect(await take()).toBeUndefined();
  });

  it('are those of somebody who is deactivated for a day', async () => {
    const id = await queue();
    await deactivate(inMinutes(-23 * 60));
    expect(await over()).toEqual([]);
    expect(await rowOf(id)).toMatchObject({ state: 'waiting', held: true });
    await deactivate(inMinutes(-25 * 60));
    expect(await over()).toMatchObject([{ id, state: 'failed', failure: 'DEACTIVATED' }]);
    await deactivate(null);
    expect(await over()).toEqual([]);
    expect(await take()).toBeUndefined();
  });

  it('are removed ninety days after they were over', async () => {
    const daysAgo = (days: number) => inMinutes(-days * 24 * 60);
    const old = await queue({ state: 'sent', endedAt: daysAgo(91) });
    const kept = [
      await queue({ state: 'sent', endedAt: daysAgo(89) }),
      await queue({ createdAt: daysAgo(400) }),
    ];
    expect(await removeOldEmails(t.db)).toBe(1);
    expect(await rowOf(old)).toBeUndefined();
    expect(await Promise.all(kept.map(rowOf))).toMatchObject([{}, {}]);
  });
});
