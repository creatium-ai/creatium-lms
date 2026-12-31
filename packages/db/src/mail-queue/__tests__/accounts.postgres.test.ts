import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { auditAbout, seedSignedIn } from '../../__tests__/people.js';
import { openRealPostgres, type RealPostgres } from '../../__tests__/real-postgres.js';
import { seedOrganisation, type TestDb } from '../../__tests__/test-db.js';
import { changeOwnSignIn, noteTwoStepOn, type PeopleActor } from '../../people/index.js';
import { mailQueue, mailQueueTurn } from '../../schema.js';
import { emailSent, endOverdueEmails, noteLinks, OWN_SIGN_IN, takeEmail } from '../index.js';

// Several servers, and accounts that are somebody in two companies. Needs TEST_POSTGRES_URL.
const url = process.env.TEST_POSTGRES_URL;
const SERVERS = 6;
const ROUNDS = 20;

it.runIf(process.env.CI)('has a real Postgres to run on in CI', () => {
  expect(url).toBeTruthy();
});

describe.skipIf(!url)('one account in two companies', { timeout: 120_000 }, () => {
  let pg: RealPostgres;
  let db: TestDb;
  let companies: string[];

  beforeAll(async () => {
    pg = await openRealPostgres(url ?? '', 'mail_queue_accounts');
    db = pg.db as unknown as TestDb;
    companies = [await seedOrganisation(db), await seedOrganisation(db)];
  });
  afterAll(() => pg.close());
  beforeEach(async () => {
    await db.delete(mailQueue);
    await db.delete(mailQueueTurn);
  });

  /** The same account as a person of each company. */
  const account = (): Promise<PeopleActor[]> => {
    const externalId = crypto.randomUUID();
    return Promise.all(
      companies.map(async (organisationId) => ({
        ...{ organisationId, requestId: 'same' },
        id: await seedSignedIn(db, organisationId, { externalId }),
      })),
    );
  };

  it('is told of one authenticator once, when both companies see it at the same moment', async () => {
    for (let round = 0; round < ROUNDS; round += 1) {
      const people = await account();
      const since = new Date();
      const looks = [...people, ...people].map((person) => noteTwoStepOn(db, person, since));
      expect((await Promise.all(looks)).filter((isFirst) => isFirst)).toHaveLength(2);
      for (const { id } of people) {
        expect(await auditAbout(db, id)).toHaveLength(1);
      }
      expect(await db.$count(mailQueue)).toBe(round + 1);
    }
  });

  it('gets its changes in order, whatever company they are made in', async () => {
    const accounts = await Promise.all(Array.from({ length: 4 }, account));
    const all = accounts.flatMap((people) => Array.from({ length: 5 }, () => people).flat());
    const sent: { userId: string; createdAt: Date }[] = [];
    const server = async () => {
      while (sent.length < all.length) {
        const email = await takeEmail(db, { kinds: [OWN_SIGN_IN] });
        if (email) {
          sent.push(...(await db.select().from(mailQueue).where(eq(mailQueue.claim, email.claim))));
          await emailSent(db, email);
        }
      }
    };
    const changes = all.map((person) =>
      changeOwnSignIn(db, person, 'person.password_changed', () => Promise.resolve()),
    );
    await Promise.all([...changes, ...Array.from({ length: SERVERS }, server)]);
    expect(sent).toHaveLength(all.length);
    for (const people of accounts) {
      const ids = people.map(({ id }) => id);
      const times = sent
        .filter(({ userId }) => ids.includes(userId))
        .map(({ createdAt }) => createdAt.getTime());
      expect(times).toHaveLength(10);
      expect(times).toEqual([...times].sort((one, other) => one - other));
    }
  });

  it('is looked up fast in a long queue that Postgres knows nothing of', async () => {
    const PEOPLE = 5_000;
    await db.execute(sql`alter table mail_queue set (autovacuum_enabled = false)`);
    await db.execute(sql`analyze mail_queue`);
    await db.execute(sql`with added as (
        insert into users (organisation_id, email, status, external_id)
        select o.id::uuid, n || '@many.test', 'active', 'many ' || n
        from generate_series(1, ${PEOPLE}::int) n
        cross join unnest(${sql.param(companies)}::text[]) o(id) returning id, organisation_id)
      insert into mail_queue (organisation_id, user_id, kind, key, send_at)
      select organisation_id, id, ${OWN_SIGN_IN}, gen_random_uuid(), now() - interval '1 hour' from added`);
    const started = Date.now();
    for (let n = 0; n < 20; n += 1) {
      await emailSent(db, (await takeEmail(db, { kinds: [OWN_SIGN_IN] }))!);
    }
    const each = (Date.now() - started) / 20;
    console.info(`taken and sent: ${each} ms`);
    expect(each).toBeLessThan(1_000);
  });

  it('leaves no email behind when servers with and without a web address look at once', async () => {
    const [{ organisationId, id }] = await account();
    const others = Array.from({ length: 59 }, () => seedSignedIn(db, organisationId));
    const people = [id, ...(await Promise.all(others))];
    const row = (userId: string) => ({ organisationId, userId, kind: 'news', key: userId });
    await db.insert(mailQueue).values(people.map(row));
    const sent: string[] = [];
    const server = async (needLinks: string[]) => {
      const kinds = [OWN_SIGN_IN, ...(needLinks.length > 0 ? [] : ['news'])];
      while (sent.length < people.length) {
        await noteLinks(db, { kinds, needLinks });
        expect(await endOverdueEmails(db, [...kinds, ...needLinks])).toEqual([]);
        const email = await takeEmail(db, { kinds });
        if (email) {
          await emailSent(db, email);
          sent.push(email.userId);
        }
      }
    };
    await Promise.all([[], ['news'], [], ['news'], [], ['news']].map(server));
    expect(sent.sort()).toEqual(people.sort());
  });
});
