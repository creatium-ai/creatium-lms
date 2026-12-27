import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { seedCourse } from '../../__tests__/course-seeds.js';
import { policy, seedActor } from '../../__tests__/people.js';
import { openRealPostgres, type RealPostgres } from '../../__tests__/real-postgres.js';
import { seedOrganisation, seedUnit, type TestDb } from '../../__tests__/test-db.js';
import { removeUnitMember } from '../../org-unit-held.js';
import { auditEvents, enrolmentRules, enrolments, orgUnitMembers, users } from '../../schema.js';
import { importPeople, type ImportedPerson } from '../import.js';
import { type ImportedChange } from '../import-changes.js';
import { peopleAt, takenEmails } from '../import-here.js';
import { updatePerson } from '../edit.js';

const url = process.env.TEST_POSTGRES_URL;
const RULES = { people: policy('people'), roles: policy('roles') };
// The most one file may hold.
const MANY = 20_000;

// Without this, dropping the variable from CI would skip every test below and stay green.
it.runIf(process.env.CI)('has a real Postgres to run on in CI', () => {
  expect(url).toBeTruthy();
});

describe.skipIf(!url)('importing people on real Postgres', { timeout: 180_000 }, () => {
  let pg: RealPostgres;
  let db: TestDb;

  beforeAll(async () => {
    pg = await openRealPostgres(url ?? '', 'import');
    db = pg.db as unknown as TestDb;
  });

  afterAll(async () => {
    await pg.close();
  });

  const list = (count: number, extra: Partial<ImportedPerson> = {}): ImportedPerson[] =>
    Array.from({ length: count }, (_, n) => ({
      email: `p${n}@example.test`,
      displayName: `Person ${n}`,
      ...extra,
    }));
  const waitingForALock = async (): Promise<number> => {
    const { rows } = await pg.pool.query(
      `select 1 from pg_stat_activity
       where datname = current_database() and wait_event_type = 'Lock'`,
    );
    return rows.length;
  };
  const addedIn = async (org: string) =>
    (await db.select().from(users).where(eq(users.organisationId, org))).filter(
      (row) => row.externalId === null,
    ).length;

  it('adds each person once when the button is pressed twice at the same moment', async () => {
    for (let round = 0; round < 10; round += 1) {
      const org = await seedOrganisation(db);
      const actors = [await seedActor(db, org, 'admin'), await seedActor(db, org, 'admin')];
      const people = list(50);
      const files = [people, [...people].reverse()];

      const outcomes = await Promise.all(
        actors.map((actor, n) => importPeople(db, actor, RULES, { people: files[n], existing: 0 })),
      );

      expect(outcomes.map((outcome) => outcome.ok && outcome.added.length).sort()).toEqual([0, 50]);
      expect(await addedIn(org)).toBe(50);
    }
  });

  const renamesOf = async (org: string, to: string): Promise<ImportedChange[]> => {
    const emails = list(50).map(({ email }) => email);
    const here = [...(await peopleAt(db, org, emails)).values()];
    return here.map((before) => ({ before, displayName: `${to} ${before.email}` }));
  };

  it('changes everyone once when two files change the same people at the same moment', async () => {
    for (let round = 0; round < 10; round += 1) {
      const org = await seedOrganisation(db);
      const actors = [await seedActor(db, org, 'admin'), await seedActor(db, org, 'admin')];
      await importPeople(db, actors[0], RULES, { people: list(50), existing: 0 });
      const files = [await renamesOf(org, 'One'), (await renamesOf(org, 'Two')).reverse()];

      const outcomes = await Promise.all(
        actors.map((actor, n) =>
          importPeople(db, actor, RULES, { people: [], changes: files[n], existing: 0 }),
        ),
      );

      expect(outcomes.filter(({ ok }) => ok)).toHaveLength(1);
      expect(outcomes.find(({ ok }) => !ok)).toEqual({ ok: false, refused: 'changed_since' });
      const names = (await db.select().from(users).where(eq(users.organisationId, org))).flatMap(
        ({ displayName }) => /^(?:One|Two)/.exec(displayName ?? '')?.[0] ?? [],
      );
      expect(names).toHaveLength(50);
      expect(new Set(names).size).toBe(1);
    }
  });

  it('never writes over a name changed by hand at the same moment', async () => {
    for (let round = 0; round < 10; round += 1) {
      const org = await seedOrganisation(db);
      const [file, hand] = [await seedActor(db, org, 'admin'), await seedActor(db, org, 'admin')];
      await importPeople(db, file, RULES, { people: list(50), existing: 0 });
      const changes = await renamesOf(org, 'File');
      const { id } = changes[round].before;

      const [outcome, byHand] = await Promise.all([
        importPeople(db, file, RULES, { people: [], changes, existing: 0 }),
        updatePerson(db, hand, RULES.people, id, { displayName: 'By hand' }),
      ]);

      expect(byHand.ok).toBe(true);
      // Whichever came first, the change by hand is the one that is left.
      const [row] = await db.select().from(users).where(eq(users.id, id));
      expect(row.displayName).toBe('By hand');
      expect(outcome).toEqual(
        outcome.ok ? { ok: true, added: [], changed: 50 } : { ok: false, refused: 'changed_since' },
      );
    }
  });

  it('waits for someone taken out of their team by hand, and neither of the two fails', async () => {
    const org = await seedOrganisation(db);
    const [file, hand] = [await seedActor(db, org, 'admin'), await seedActor(db, org, 'admin')];
    const [from, to] = [await seedUnit(db, org), await seedUnit(db, org)];
    const people = list(1, { unitId: from });
    await importPeople(db, file, RULES, { people, existing: 0 });
    const [before] = (await peopleAt(db, org, [people[0].email])).values();
    const theirs = eq(orgUnitMembers.userId, before.id);

    const { byHand, moving } = await db.transaction(async (tx) => {
      // As far as the removal is when it has the place, and does not yet end the courses.
      await tx.select().from(orgUnitMembers).where(theirs).for('update');
      const changes = [{ before, unitId: to }];
      const started = importPeople(db, file, RULES, { people: [], changes, existing: 0 });
      await vi.waitFor(async () => expect(await waitingForALock()).toBeGreaterThan(0), 5000);
      const target = { unitId: from, userId: before.id };
      const removed = await removeUnitMember(tx as unknown as TestDb, hand, target);
      return { byHand: removed, moving: started };
    });

    expect(byHand).toEqual({ remainingSources: [] });
    expect(await moving).toEqual({ ok: false, refused: 'changed_since' });
    expect(await db.select().from(orgUnitMembers).where(theirs)).toEqual([]);
  });

  it(`imports a file of ${MANY} people into a team whose rule gives a course`, async () => {
    const org = await seedOrganisation(db);
    const actor = await seedActor(db, org, 'admin');
    const orgUnitId = await seedUnit(db, org);
    const courseId = await seedCourse(db, org);
    await db
      .insert(enrolmentRules)
      .values({ organisationId: org, courseId, kind: 'unit', orgUnitId });
    const people = list(MANY, { role: 'manager', unitId: orgUnitId });

    const started = Date.now();
    const outcome = await importPeople(db, actor, RULES, { people, existing: 0 });
    const took = Date.now() - started;
    const taken = await takenEmails(
      db,
      org,
      people.map(({ email }) => email),
    );

    expect(outcome.ok && outcome.added.length).toBe(MANY);
    expect(taken.size).toBe(MANY);
    const [{ records }] = await db
      .select({ records: sql<number>`count(*)`.mapWith(Number) })
      .from(auditEvents)
      .where(eq(auditEvents.organisationId, org));
    expect(records).toBe(3 * MANY + 1);
    expect(await db.$count(enrolments, eq(enrolments.courseId, courseId))).toBe(MANY);
    console.info(`${MANY} people imported in ${took} ms`);
  });
});
