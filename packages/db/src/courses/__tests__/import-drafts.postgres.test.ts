import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { policy, seedActor } from '../../__tests__/people.js';
import { openRealPostgres, type RealPostgres } from '../../__tests__/real-postgres.js';
import { seedOrganisation, type TestDb } from '../../__tests__/test-db.js';
import { CompanyClosedError } from '../../company-access.js';
import { type PeopleActor } from '../../people/types.js';
import { courses, organisations } from '../../schema.js';
import { importDrafts } from '../import-drafts.js';
import { draft, importOf } from './drafts-to-make.js';

// These need TEST_POSTGRES_URL. The in-process database has one connection, so nothing waits there.
const url = process.env.TEST_POSTGRES_URL;
const RULES = policy('courses');

it.runIf(process.env.CI)('has a real Postgres to run on in CI', () => {
  expect(url).toBeTruthy();
});

describe.skipIf(!url)('two imports at once', { timeout: 60_000 }, () => {
  let real: RealPostgres;
  let db: TestDb;
  let organisationId: string;
  let one: PeopleActor;
  let other: PeopleActor;

  beforeAll(async () => {
    real = await openRealPostgres(url ?? '', 'import_drafts');
    db = real.db as unknown as TestDb;
  });
  beforeEach(async () => {
    organisationId = await seedOrganisation(db);
    one = await seedActor(db, organisationId, 'author');
    other = await seedActor(db, organisationId, 'admin');
  });
  afterAll(() => real.close());

  const made = () => db.select().from(courses).where(eq(courses.organisationId, organisationId));
  const statuses = (all: { status: string }[]) => all.map(({ status }) => status).sort();
  const close = { closedAt: new Date() };
  const mine = () => eq(organisations.id, organisationId);

  it('makes the courses once when the same one is sent several times', async () => {
    const asked = importOf([draft('Fire'), draft('Water')]);
    const all = await Promise.all(
      Array.from({ length: 6 }, () => importDrafts(db, one, RULES, asked)),
    );
    expect(statuses(all)).toEqual([...Array<string>(5).fill('already_made'), 'made']);
    expect(await made()).toHaveLength(2);
  });

  it('tells the second of two admins that the titles are here now', async () => {
    const all = await Promise.all(
      [one, other].map((actor) => importDrafts(db, actor, RULES, importOf([draft('Fire')]))),
    );
    expect(statuses(all)).toEqual(['changed_since', 'made']);
    expect(await made()).toHaveLength(1);
  });

  describe('with titles that were here already', () => {
    const here = [{ title: 'Fire', courses: 1 }];
    const ask = () => importOf([draft('Fire')], { here });
    beforeEach(() => importDrafts(db, one, RULES, importOf([draft('Fire')])));

    it('tells the second of two tabs that there is one more now', async () => {
      const all = await Promise.all(
        [one, other].map((actor) => importDrafts(db, actor, RULES, ask())),
      );
      expect(statuses(all)).toEqual(['changed_since', 'made']);
      expect(await made()).toHaveLength(2);
    });

    it('knows a save that is sent again, at the same moment and later', async () => {
      const [mine, theirs] = [ask(), ask()];
      const all = await Promise.all(
        [mine, mine, theirs, theirs].map((asked) => importDrafts(db, one, RULES, asked)),
      );
      expect(statuses(all)).toEqual(['already_made', 'changed_since', 'changed_since', 'made']);
      const saved = all[0].status === 'changed_since' ? theirs : mine;
      expect(await importDrafts(db, one, RULES, saved)).toEqual({
        status: 'already_made',
        courses: 1,
      });
      expect(await made()).toHaveLength(2);
    });
  });

  it('waits for a company that is being closed, and then makes nothing', async () => {
    let asked: Promise<unknown> = Promise.resolve();
    await db.transaction(async (tx) => {
      await tx.update(organisations).set(close).where(mine());
      asked = importDrafts(db, one, RULES, importOf([draft('Fire')])).catch((err: unknown) => err);
      await new Promise((resolve) => setTimeout(resolve, 300));
    });
    expect(await asked).toBeInstanceOf(CompanyClosedError);
    expect(await made()).toEqual([]);
  });

  it('is finished before the company closes, when it came first', async () => {
    let foundOnClosing: Promise<{ title: string }[]> = Promise.resolve([]);
    const asked = await importDrafts(db, one, RULES, {
      ...importOf([draft('Fire')]),
      // Asked while the company is held, so the closing has to wait until the import is final.
      isSeen: () => {
        foundOnClosing = db.transaction(
          async (tx) => {
            await tx.update(organisations).set(close).where(mine());
            return tx
              .select({ title: courses.title })
              .from(courses)
              .where(eq(courses.organisationId, organisationId));
          },
          { isolationLevel: 'read committed' },
        );
        return true;
      },
    });
    expect(asked.status).toBe('made');
    // What the closing sees, and not whose answer comes back first: that can be either.
    expect(await foundOnClosing).toEqual([{ title: 'Fire' }]);
  });

  it('gives up after a while instead of waiting for ever', async () => {
    await db.transaction(async (tx) => {
      await tx.select().from(organisations).where(mine()).for('update');
      const asked = importDrafts(db, one, RULES, importOf([draft('Fire')]));
      expect(await asked).toEqual({ status: 'busy' });
    });
    expect(await made()).toEqual([]);
  });

  it('makes a hundred courses of twenty lessons well within a request', async () => {
    const lessons = draft('').modules[0].items;
    const long = Array.from({ length: 100 }, (_, at) => ({
      ...draft(`Course ${at}`),
      modules: [{ title: 'Start', items: Array.from({ length: 10 }, () => lessons).flat() }],
    }));
    const start = performance.now();
    expect(await importDrafts(db, one, RULES, importOf(long))).toMatchObject({ status: 'made' });
    expect(performance.now() - start).toBeLessThan(20_000);
    expect(await made()).toHaveLength(100);
  });
});
