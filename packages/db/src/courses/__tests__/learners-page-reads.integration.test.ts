import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { seedCourse } from '../../__tests__/course-seeds.js';
import {
  openTestDb,
  seedOrganisation,
  type OpenTestDb,
  type TestDb,
} from '../../__tests__/test-db.js';
import { wholeOrganisation } from '../../unit-scope.js';
import { listCourseLearners } from '../lists.js';

const PEOPLE = 2_000;
const LIMIT = 10;

let t: OpenTestDb;

beforeAll(async () => {
  t = await openTestDb();
});

afterAll(async () => {
  await t.close();
});

/** Everyone started. This database never gathers figures by itself, as right after an import. */
async function courseWithPeople() {
  const organisationId = await seedOrganisation(t.db);
  const courseId = await seedCourse(t.db, organisationId);
  await t.db.execute(sql`
    with person as (
      insert into users (organisation_id, email, status)
      select ${organisationId}::uuid, 'p' || n || '@example.test', 'active'
      from generate_series(1, ${PEOPLE}::int) n returning id)
    insert into enrolments (organisation_id, user_id, course_id)
    select ${organisationId}::uuid, id, ${courseId}::uuid from person`);
  await t.db.execute(sql`
    insert into attempts (organisation_id, enrolment_id)
    select organisation_id, id from enrolments where course_id = ${courseId}`);
  return { scope: wholeOrganisation(organisationId), courseId, limit: LIMIT };
}

// The count goes on from what the connection did before, so only a difference says something.
async function readsOf(tx: Pick<TestDb, 'execute'>): Promise<number> {
  const { rows } = await tx.execute<{ reads: number }>(sql`
    select sum(coalesce(idx_tup_fetch, 0) + seq_tup_read)::int as reads
    from pg_stat_xact_user_tables where relname in ('users', 'attempts')`);
  return rows[0].reads;
}

it('a page of learners reads only the people on it, before the database knows the table', async () => {
  const request = await courseWithPeople();
  const reads = await t.db.transaction(async (tx) => {
    const before = await readsOf(tx);
    const page = await listCourseLearners(tx, request);
    expect(page?.items).toHaveLength(LIMIT);
    expect(page?.items.every(({ attempt }) => attempt !== null)).toBe(true);
    return (await readsOf(tx)) - before;
  });
  expect(reads).toBeGreaterThan(0);
  expect(reads).toBeLessThan(10 * LIMIT);
});
