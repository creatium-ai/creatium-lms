import { sql } from 'drizzle-orm';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { openOwnDatabase, type OwnDatabase } from '../../__tests__/own-database.js';
import * as schema from '../../schema.js';
import { wholeOrganisation, type UnitScope } from '../../unit-scope.js';
import { listAllLearners } from '../learners-of-all.js';

// These need TEST_POSTGRES_URL, as CI sets it: they are about the time the real server takes.
const url = process.env.TEST_POSTGRES_URL;

const PEOPLE = 10_000;
const COURSES = 400;
const COURSES_EACH = 20;
const UNITS = 100;
/** One late course for each person fills one file. */
const FILE_ROWS = PEOPLE;
// The file is asked for by a person who waits for it, once a month.
const BUDGET_MS = 6_000;

describe.skipIf(!url)(`the learners of all courses among ${PEOPLE * COURSES_EACH}`, () => {
  let own: OwnDatabase;
  let pool: pg.Pool;
  let db: NodePgDatabase<typeof schema>;
  let everyone: UnitScope;
  let team: UnitScope;

  beforeAll(async () => {
    own = await openOwnDatabase(url ?? '', 'learners_of_all');
    pool = new pg.Pool({ connectionString: own.url, max: 2 });
    db = drizzle(pool, { schema });
    const [{ id: org }] = await db
      .insert(schema.organisations)
      .values({ name: 'Many' })
      .returning();
    everyone = wholeOrganisation(org);
    await db.execute(sql`
      insert into users (organisation_id, email, display_name, status)
      select ${org}::uuid, 'many' || g || '@big.test', 'Person ' || g, 'active'
      from generate_series(1, ${PEOPLE}) g`);
    await db.execute(sql`
      insert into courses (organisation_id, title, published, kind, content_url, completion_rule)
      select ${org}::uuid, 'Course ' || g, true, 'link', 'https://example.test/' || g, 'on_confirm'
      from generate_series(1, ${COURSES}) g`);
    // The first course of each person is late. Half of the others are done.
    await db.execute(sql`
      insert into enrolments (organisation_id, user_id, course_id, due_at, completed_at)
      select ${org}::uuid, u.id, c.id,
        case when k = 0 then now() - interval '1 day'
          when n % 3 = 0 then now() + interval '30 days' end,
        case when k > 0 and n % 2 = 0 then now() - interval '2 days' end
      from (select id, row_number() over (order by id) as r from users) u
      cross join generate_series(0, ${COURSES_EACH - 1}) k
      cross join lateral (select u.r * ${COURSES_EACH} + k as n) at
      join (select id, row_number() over (order by id) as r from courses) c
        on c.r = (u.r + k * 7) % ${COURSES} + 1`);
    await db.execute(sql`
      insert into attempts (organisation_id, enrolment_id, number)
      select organisation_id, id, 1 from enrolments where completed_at is not null`);
    await db.execute(sql`
      insert into org_units (organisation_id, kind, name)
      select ${org}::uuid, 'team', 'Team ' || g from generate_series(1, ${UNITS}) g`);
    await db.execute(sql`
      insert into org_unit_members (organisation_id, org_unit_id, user_id)
      select ${org}::uuid, n.id, u.id
      from (select id, row_number() over (order by id) as r from users) u
      join (select id, row_number() over (order by id) as r from org_units) n
        on n.r = u.r % ${UNITS} + 1`);
    await db.execute(sql`analyze`);
    const [unit] = await db.select().from(schema.orgUnits).limit(1);
    team = { organisationId: org, units: [unit.id] };
  }, 300_000);
  afterAll(async () => {
    await pool.end();
    await own.drop();
  });

  const timed = async (asked: Parameters<typeof listAllLearners>[1]) => {
    const start = performance.now();
    const rows = await listAllLearners(db, asked);
    const ms = Math.round(performance.now() - start);
    console.info(`${asked.status ?? 'all'}: ${rows.length} rows in ${ms} ms`);
    return { rows, ms };
  };

  it('finds a full file of late ones in time, and all of them', async () => {
    const { rows, ms } = await timed({ scope: everyone, status: 'late', limit: FILE_ROWS + 1 });
    expect(rows).toHaveLength(FILE_ROWS);
    expect(rows.every(({ overdue }) => overdue)).toBe(true);
    expect(ms).toBeLessThan(BUDGET_MS);
  }, 60_000);

  it('knows in time that everyone is too many', async () => {
    const { rows, ms } = await timed({ scope: everyone, limit: FILE_ROWS + 1 });
    expect(rows).toHaveLength(FILE_ROWS + 1);
    expect(ms).toBeLessThan(BUDGET_MS);
  }, 60_000);

  it.each(['all', 'late'] as const)('finds those of one team in time: %s', async (status) => {
    const { rows, ms } = await timed({ scope: team, status, limit: FILE_ROWS + 1 });
    expect(rows.length).toBeGreaterThan(0);
    expect(ms).toBeLessThan(BUDGET_MS);
  });
});
