import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import {
  emailFailed,
  emailSent,
  endOverdueEmails,
  endRestoredEmails,
  OWN_SIGN_IN,
  takeEmail,
} from '../index.js';
import { changeOwnSignIn } from '../../people/index.js';
import { mailQueue, mailQueueLook } from '../../schema.js';
import { openRealPostgres, type RealPostgres } from '../../__tests__/real-postgres.js';
import { seedOrganisation, seedPerson, type TestDb } from '../../__tests__/test-db.js';

// The in-process database has one connection. These need TEST_POSTGRES_URL, as CI sets it.
const url = process.env.TEST_POSTGRES_URL;
const PEOPLE = 60;
const THINGS = 5;
const SERVERS = 6;

it.runIf(process.env.CI)('has a real Postgres to run on in CI', () => {
  expect(url).toBeTruthy();
});

describe.skipIf(!url)('several servers at the same moment', { timeout: 120_000 }, () => {
  let pg: RealPostgres;
  let db: TestDb;

  beforeAll(async () => {
    pg = await openRealPostgres(url ?? '', 'mail_queue');
    db = pg.db as unknown as TestDb;
  });
  afterAll(() => pg.close());

  /** One server, until it finds nothing. It also looks for what is over, as each does. */
  const sendAll = async (): Promise<string[]> => {
    const people: string[] = [];
    for (;;) {
      if (people.length % 5 === 0) {
        expect(await endOverdueEmails(db, ['news'])).toEqual([]);
      }
      const email = await takeEmail(db, { kinds: ['news'] });
      if (!email) {
        return people;
      }
      people.push(email.userId);
      await emailSent(db, email);
    }
  };

  it('send one email a person, with all that waits for them', async () => {
    const org = await seedOrganisation(db);
    const people = await Promise.all(
      Array.from({ length: PEOPLE }, () => seedPerson(db, org, { status: 'active' })),
    );
    const rows = people.flatMap((userId) =>
      Array.from({ length: THINGS }, (_unused, n) => ({
        ...{ organisationId: org, userId, kind: 'news', key: `${userId} ${n}` },
      })),
    );
    await db.insert(mailQueue).values(rows);
    const sent = (await Promise.all(Array.from({ length: SERVERS }, sendAll))).flat();
    expect(sent.sort()).toEqual([...people].sort());
    const stored = await db.select().from(mailQueue);
    expect(new Set(stored.map(({ state }) => state))).toEqual(new Set(['sent']));
    expect(new Set(stored.map(({ claim }) => claim)).size).toBe(PEOPLE);
  });

  it('end what waited in a backup once, and none ends what was added since', async () => {
    const organisationId = await seedOrganisation(db);
    const userId = await seedPerson(db, organisationId, { status: 'active' });
    const add = (key: string) =>
      db.insert(mailQueue).values({ organisationId, userId, kind: 'news', key });
    await add('before');
    for (let round = 0; round < 10; round += 1) {
      await db.delete(mailQueueLook);
      await db.insert(mailQueueLook).values({ lookedAt: new Date(), writtenBy: 'another' });
      const looks = Array.from({ length: SERVERS }, () => endRestoredEmails(db));
      const ended = (await Promise.all(looks)).flat();
      expect(ended).toHaveLength(1);
      await add(`since ${round}`);
      expect(await endRestoredEmails(db)).toEqual([]);
    }
  });

  it('do not wait for somebody who is being changed, and take the next one', async () => {
    await db.delete(mailQueue);
    const organisationId = await seedOrganisation(db);
    const [locked, free] = [
      await seedPerson(db, organisationId, { status: 'active' }),
      await seedPerson(db, organisationId, { status: 'active' }),
    ];
    const row = (userId: string, minute: number) => ({
      ...{ organisationId, userId, kind: 'news', key: userId, sendAt: new Date(minute * 60_000) },
    });
    await db.insert(mailQueue).values([row(locked, 1), row(free, 2)]);
    let release: () => void = () => undefined;
    const isReleased = new Promise<void>((resolve) => (release = resolve));
    let holding: Promise<unknown> = Promise.resolve();
    await new Promise<void>((resolve, reject) => {
      holding = db.transaction(async (tx) => {
        await tx.select().from(mailQueue).where(eq(mailQueue.userId, locked)).for('update');
        resolve();
        await isReleased;
      });
      holding.catch(reject);
    });
    const taking = takeEmail(db, { kinds: ['news'] });
    const tooLong = new Promise<string>((resolve) => setTimeout(resolve, 5_000, 'waited'));
    const first = await Promise.race([taking, tooLong]);
    release();
    await Promise.all([holding, taking]);
    expect(first).toMatchObject({ userId: free });
  });

  it('never skips over an earlier locked sign-in change for the same person', async () => {
    await db.delete(mailQueue);
    const organisationId = await seedOrganisation(db);
    const person = () => seedPerson(db, organisationId, { status: 'active' });
    const [userId, other] = [await person(), await person()];
    const row = (who: string, order: number) => ({
      organisationId,
      userId: who,
      kind: OWN_SIGN_IN,
      key: String(order),
      createdAt: new Date(order),
      sendAt: new Date(order),
    });
    await db.insert(mailQueue).values([row(userId, 1), row(userId, 2), row(other, 3)]);
    const take = () => takeEmail(db, { kinds: [OWN_SIGN_IN] });
    await db.transaction(async (tx) => {
      await tx.select().from(mailQueue).where(eq(mailQueue.key, '1')).for('update');
      const free = await Promise.race([
        take(),
        new Promise((resolve) => setTimeout(resolve, 5000)),
      ]);
      expect(free).toMatchObject({ userId: other });
    });
    for (const key of ['1', '2']) {
      const taken = (await take())!;
      const rows = await db.select().from(mailQueue).where(eq(mailQueue.claim, taken.claim));
      expect(rows).toMatchObject([{ key, userId }]);
      await emailSent(db, taken);
    }
  });

  it('send each sign-in change once and in order, while more are made', async () => {
    await db.delete(mailQueue);
    const org = await seedOrganisation(db);
    const people = await Promise.all(
      Array.from({ length: 4 }, () => seedPerson(db, org, { status: 'active' })),
    );
    const change = (id: string) =>
      changeOwnSignIn(
        db,
        { id, organisationId: org, requestId: 'same' },
        'person.password_changed',
        () => Promise.resolve(),
      );
    const sent: { userId: string; createdAt: Date }[] = [];
    const server = async () => {
      while (sent.length < people.length * THINGS) {
        const email = await takeEmail(db, { kinds: [OWN_SIGN_IN] });
        if (email) {
          sent.push(...(await db.select().from(mailQueue).where(eq(mailQueue.claim, email.claim))));
          await emailSent(db, email);
        }
      }
    };
    const changes = people.flatMap((id) => Array.from({ length: THINGS }, () => change(id)));
    const servers = Array.from({ length: SERVERS }, server);
    expect(new Set(await Promise.all(changes))).toEqual(new Set([true]));
    await Promise.all(servers);
    expect(sent).toHaveLength(people.length * THINGS);
    for (const id of people) {
      const times = sent
        .filter(({ userId }) => userId === id)
        .map((row) => row.createdAt.getTime());
      expect(times).toEqual([...times].sort((one, other) => one - other));
    }
  });

  it('begin one pause between them, whatever was on its way', async () => {
    await db.delete(mailQueue);
    const org = await seedOrganisation(db);
    const people = await Promise.all(
      Array.from({ length: 20 }, () => seedPerson(db, org, { status: 'active' })),
    );
    const rows = people.map((userId) => ({
      organisationId: org,
      userId,
      kind: 'news',
      key: userId,
    }));
    await db.insert(mailQueue).values(rows);
    const takeAll = async () => {
      const takes = Array.from({ length: SERVERS }, () => takeEmail(db, { kinds: ['news'] }));
      return (await Promise.all(takes)).filter((email) => email !== undefined);
    };
    const fault = { failure: 'DEADLINE', is: 'unsure' } as const;
    // What was on its way at all of them fails, and that is one pause.
    const minutes = await Promise.all(
      (await takeAll()).map((email) => emailFailed(db, email, fault)),
    );
    expect(minutes.filter((pause) => pause !== undefined)).toEqual([1]);
    expect(await takeAll()).toEqual([]);
  });
});
