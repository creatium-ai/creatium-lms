import { count, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../__tests__/test-db.js';
import { rowsOf } from '../../courses/raw.js';
import * as schema from '../../schema.js';
import { fillLargeCompany } from '../fill/fill.js';
import { OTHER, TINY, TODAY } from './companies.js';

const fill = ({ db }: OpenTestDb) =>
  fillLargeCompany(db, { companies: [TINY, OTHER], today: TODAY });

// Nothing that the database itself made up as it wrote: an id of its own or the time of the run.
const CONTENTS = sql`
  select 'user' as kind, md5(string_agg(u::text, ',' order by id)) as rows from users u
  union all select 'course', md5(string_agg(c::text, ',' order by id)) from courses c
  union all select 'enrolment', md5(string_agg(
    concat_ws(' ', user_id, course_id, created_at, completed_at, removed_at), ','
    order by user_id, course_id)) from enrolments`;

const TABLES = {
  users: schema.users,
  units: schema.orgUnits,
  groups: schema.groupMembers,
  rules: schema.enrolmentRuleCoverage,
  paths: schema.learningPathLearners,
  items: schema.courseItems,
  attempts: schema.attempts,
  activity: schema.learnerActivity,
  audit: schema.auditEvents,
};

describe('the made-up companies', () => {
  let first: OpenTestDb;
  const one = async <Row>(query: ReturnType<typeof sql>): Promise<Row> =>
    (await rowsOf<Row>(first.db, query))[0];

  beforeAll(async () => {
    first = await openTestDb();
    await fill(first);
  });
  afterAll(() => first.close());

  it('has the people it was asked for, each at an address nobody owns', async () => {
    const found = await one<{ people: number; elsewhere: number }>(
      sql`select count(*)::int as people,
        (count(*) filter (where email not like '%@example.com'))::int as elsewhere from users`,
    );
    expect(found).toEqual({ people: TINY.people + OTHER.people, elsewhere: 0 });
  });

  it.each(Object.entries(TABLES))('has %s', async (_name, table) => {
    const [found] = await first.db.select({ rows: count() }).from(table);
    expect(found.rows).toBeGreaterThan(0);
  });

  it('has enrolments that were completed, opened, not opened and taken away', async () => {
    const shares = await one<Record<string, number>>(
      sql`select avg((completed_at is not null)::int)::float8 as completed,
        avg((removed_at is not null)::int)::float8 as removed,
        avg(exists(select 1 from attempts a where a.enrolment_id = e.id)::int)::float8 as opened
      from enrolments e`,
    );
    expect(shares.completed).toBeGreaterThan(0.4);
    expect(shares.completed).toBeLessThan(shares.opened);
    expect(shares.opened).toBeLessThan(0.85);
    expect(shares.removed).toBeGreaterThan(0);
  });

  it('puts nothing in the future of its day, and no end before a beginning', async () => {
    const day = sql`${TODAY.toISOString()}::timestamptz`;
    const found = await one<{ wrong: number }>(
      sql`select count(*)::int as wrong from attempts a join enrolments e on e.id = a.enrolment_id
        where a.last_activity_at > ${day} or a.started_at < e.created_at
          or a.completed_at < a.started_at or e.completed_at > ${day}`,
    );
    expect(found.wrong).toBe(0);
  });

  it('makes the same companies on every run', async () => {
    const again = await openTestDb();
    try {
      await fill(again);
      expect(await rowsOf(again.db, CONTENTS)).toEqual(await rowsOf(first.db, CONTENTS));
    } finally {
      await again.close();
    }
  });
});

describe('a database that already holds a company', () => {
  it('is refused, and nothing is written', async () => {
    const held = await openTestDb();
    try {
      await seedOrganisation(held.db);
      await expect(fill(held)).rejects.toThrow('already holds a company');
      expect(await held.db.$count(schema.organisations)).toBe(1);
      expect(await held.db.$count(schema.users)).toBe(0);
    } finally {
      await held.close();
    }
  });
});
