import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { openRealPostgres, type RealPostgres } from '../../__tests__/real-postgres.js';
import { type TestDb } from '../../__tests__/test-db.js';
import { emailNotWritten, emailSent, type TakenEmail } from '../../mail-queue/index.js';
import { courses, mailQueue, users } from '../../schema.js';
import { readCourseLetter } from '../letter.js';
import { companyWithEmails, give, next, tenMinutesLater, waitingFor } from './world.js';

// The in-process database has one connection, so nothing can change in the middle there.
const url = process.env.TEST_POSTGRES_URL;

/** The same database, where somebody else makes `change` right before the second statement. */
function changedInBetween(db: TestDb, change: () => Promise<unknown>): TestDb {
  let statements = 0;
  const watched = <T extends object>(on: T): T =>
    new Proxy(on, {
      get(target, name) {
        const value = Reflect.get(target, name) as unknown;
        if (typeof value !== 'function') {
          return value;
        }
        const call = value.bind(target) as (...given: unknown[]) => unknown;
        if (name === 'transaction') {
          return (work: (tx: object) => unknown, config: unknown) =>
            call((tx: object) => work(watched(tx)), config);
        }
        if (name !== 'execute') {
          return call;
        }
        return async (query: unknown) => {
          statements += 1;
          if (statements === 2) {
            await change();
          }
          return call(query);
        };
      },
    });
  return watched(db);
}

describe.skipIf(!url)('a letter while something changes', () => {
  let pg: RealPostgres;
  let db: TestDb;
  let someone: string;
  let stays: string;
  let other: string;
  let email: TakenEmail;

  beforeAll(async () => {
    pg = await openRealPostgres(url ?? '', 'letter');
    db = pg.db as unknown as TestDb;
  });
  afterAll(() => pg.close());
  beforeEach(async () => {
    await db.delete(mailQueue);
    const company = await companyWithEmails(db);
    ({ someone } = company);
    [stays, other] = [await give(db, company.org, someone), await give(db, company.org, someone)];
    await tenMinutesLater(db, company.org);
    email = (await next(db))!;
  });

  const change = (values: Partial<typeof courses.$inferInsert>) =>
    db.update(courses).set(values).where(eq(courses.id, other));
  const readWhile = async (during: () => Promise<unknown>) => {
    const letter = await readCourseLetter(changedInBetween(db, during), email);
    return letter?.courses.map(({ id, title }) => ({ id, title }));
  };

  it('tells of a course as it was while it was published', async () => {
    const [{ title }] = await db.select().from(courses).where(eq(courses.id, other));
    const told = await readWhile(() => change({ published: false, title: 'Not for anyone yet' }));
    expect(told).toHaveLength(2);
    expect(told).toContainEqual({ id: other, title });
  });

  it('keeps a course waiting that is published a moment too late', async () => {
    await change({ published: false });
    const told = await readWhile(() => change({ published: true }));
    expect(told).toMatchObject([{ id: stays }]);
    await emailSent(db, email);
    expect(await waitingFor(db, someone)).toEqual([other]);
  });

  it('does not lose the email of somebody who is deactivated in the middle', async () => {
    const values = { status: 'deactivated', deactivatedAt: new Date() } as const;
    const deactivate = () => db.update(users).set(values).where(eq(users.id, someone));
    expect(await readWhile(deactivate)).toHaveLength(2);
  });

  it('fails when its rows change at the same moment, and is tried again', async () => {
    await change({ published: false });
    let reading: Promise<unknown> = Promise.resolve();
    await db.transaction(async (tx) => {
      await tx.update(mailQueue).set({ failure: 'OTHER' }).where(eq(mailQueue.claim, email.claim));
      reading = readCourseLetter(db, email).catch((err: unknown) => err);
      // It has begun, and waits for this change.
      await new Promise((resolve) => setTimeout(resolve, 500));
    });
    expect(await reading).toMatchObject({ cause: { code: '40001' } });
    await emailNotWritten(db, email);
    expect((await waitingFor(db, someone)).sort()).toEqual([stays, other].sort());
  });
});
