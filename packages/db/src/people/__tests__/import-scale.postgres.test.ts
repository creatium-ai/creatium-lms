import { and, eq, isNull, sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedCourse } from '../../__tests__/course-seeds.js';
import { policy, seedActor } from '../../__tests__/people.js';
import { openRealPostgres, type RealPostgres } from '../../__tests__/real-postgres.js';
import { seedOrganisation, seedUnit, type TestDb } from '../../__tests__/test-db.js';
import * as schema from '../../schema.js';
import { importPeople } from '../import.js';
import { type ImportedChange } from '../import-changes.js';
import { peopleAt } from '../import-here.js';

const { enrolmentRules, enrolments, orgUnitMembers, personInvites } = schema;

// These need TEST_POSTGRES_URL, a real Postgres whose user may create a database.
const url = process.env.TEST_POSTGRES_URL;
const RULES = { people: policy('people'), roles: policy('roles') };
const PEOPLE = 10_000;
// Each takes well under a second. One that compares every person with every line takes far longer.
const STATEMENT_LIMIT_MS = 10_000;
const TABLES = [
  'users',
  'org_unit_members',
  'role_assignments',
  'person_invites',
  'enrolments',
  'audit_events',
];

// Without this, dropping the variable from CI would skip the test below and stay green.
it.runIf(process.env.CI)('has a real Postgres to run on in CI', () => {
  expect(url).toBeTruthy();
});

describe.skipIf(!url)('a long file soon after the first one', { timeout: 180_000 }, () => {
  let real: RealPostgres;
  let pool: pg.Pool;
  let db: TestDb;

  // A database of its own, that Postgres does not look at by itself: it goes on planning for the
  // people of another company, and for one person in this one.
  beforeAll(async () => {
    real = await openRealPostgres(url ?? '', 'import_scale');
    for (const table of TABLES) {
      await real.pool.query(`alter table ${table} set (autovacuum_enabled = false)`);
    }
    const { connectionString } = real.pool.options;
    pool = new pg.Pool({ connectionString, max: 4, statement_timeout: STATEMENT_LIMIT_MS });
    db = drizzle(pool, { schema }) as unknown as TestDb;
  });

  afterAll(async () => {
    await pool.end();
    await real.close();
  });

  const list = (count: number, unitOf: (n: number) => string | undefined = () => undefined) =>
    Array.from({ length: count }, (_, n) => ({
      email: `p${n}@example.test`,
      displayName: `Person ${n}`,
      unitId: unitOf(n),
    }));
  const inviteAll = (org: string) =>
    db.execute(sql`insert into ${personInvites} (organisation_id, user_id, token_hash, expires_at)
      select ${org}::uuid, id, encode(sha256(id::text::bytea), 'hex'), now() + interval '1 day'
      from users where organisation_id = ${org}::uuid and status = 'invited'`);
  const teamWithCourse = async (org: string) => {
    const orgUnitId = await seedUnit(db, org);
    const courseId = await seedCourse(db, org);
    await db
      .insert(enrolmentRules)
      .values({ organisationId: org, courseId, kind: 'unit', orgUnitId });
    return { orgUnitId, courseId };
  };

  it(`renames ${PEOPLE} people, gives them a role and swaps their teams`, async () => {
    const other = await seedOrganisation(db);
    const theirs = { people: list(500), existing: 0 };
    await importPeople(db, await seedActor(db, other, 'admin'), RULES, theirs);
    await db.execute(sql`analyze`);

    const org = await seedOrganisation(db);
    const actor = await seedActor(db, org, 'admin');
    const teams = [await teamWithCourse(org), await teamWithCourse(org)];
    // A third of them in each team, and a third in none.
    const people = list(PEOPLE, (n) => teams.at(n % 3)?.orgUnitId);
    const first = await importPeople(db, actor, RULES, { people, existing: 0 });
    expect(first.ok && first.added.length).toBe(PEOPLE);
    await inviteAll(org);
    const emails = people.map(({ email }) => email);

    const started = Date.now();
    const here = await peopleAt(db, org, emails);
    const changes = [...here.values()].map((before): ImportedChange => {
      const [from] = before.unitIds;
      const to = from === teams[0].orgUnitId ? teams[1] : teams[0];
      return {
        before,
        displayName: `New ${before.email}`,
        role: 'manager',
        unitId: to.orgUnitId,
      };
    });
    const outcome = await importPeople(db, actor, RULES, { people: [], changes, existing: 0 });
    console.info(`${PEOPLE} people read and changed in ${Date.now() - started} ms`);

    expect(outcome).toEqual({ ok: true, added: [], changed: PEOPLE });
    const now = await peopleAt(db, org, emails);
    const wrong = changes.filter(({ before, displayName, unitId }) => {
      const person = now.get(before.email);
      const is = [person?.displayName, person?.roles.join(), person?.unitIds.join()];
      return is.join() !== [displayName, 'manager', unitId].join();
    });
    expect(wrong).toEqual([]);
    expect(await db.$count(orgUnitMembers, eq(orgUnitMembers.organisationId, org))).toBe(PEOPLE);
    const open = and(eq(personInvites.organisationId, org), isNull(personInvites.cancelledAt));
    expect(await db.$count(personInvites, open)).toBe(0);
    // Everyone has the course of the team they are in now, and no longer the one of the other.
    const perCourse = teams.map(({ courseId, orgUnitId }) => {
      const moved = changes.filter(({ unitId }) => unitId === orgUnitId).length;
      return db
        .$count(enrolments, and(eq(enrolments.courseId, courseId), isNull(enrolments.removedAt)))
        .then((count) => [count, moved]);
    });
    for (const [count, moved] of await Promise.all(perCourse)) {
      expect(count).toBe(moved);
    }
  });
});
