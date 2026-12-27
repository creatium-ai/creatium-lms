import { eq, sql } from 'drizzle-orm';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { openOwnDatabase, type OwnDatabase } from '../../__tests__/own-database.js';
import * as schema from '../../schema.js';
import { wholeOrganisation, type UnitScope } from '../../unit-scope.js';
import { listCourseLearners, type CourseLearnersRequest } from '../lists.js';

// These need TEST_POSTGRES_URL, as CI sets it: they are about the time the real server takes.
const url = process.env.TEST_POSTGRES_URL;

const PEOPLE = 20_000;
/** Every second person. */
const LEARNERS = PEOPLE / 2;
/** Each team has two below it, so the lowest are eleven levels down. */
const LEVELS = 11;
const TEAMS = 2 ** LEVELS - 1;
const PAGE = 50;
const FILE = 10_000;
/** What someone who opens the page, and someone who waits for a file, would not mind. */
const BUDGET_MS = { page: 1_000, file: 6_000 };

describe.skipIf(!url)(`the learners of one team or group among ${LEARNERS}`, () => {
  let own: OwnDatabase;
  let pool: pg.Pool;
  let db: NodePgDatabase<typeof schema>;
  let courseId: string;
  let everyone: UnitScope;
  const among: Record<string, CourseLearnersRequest['groupId']> = {};

  async function addTeams(org: string) {
    for (let level = 0; level < LEVELS; level += 1) {
      const first = 2 ** level;
      await db.execute(sql`
        insert into org_units (organisation_id, kind, name, parent_id)
        select ${org}::uuid, 'team', 'Team ' || g,
          (select id from org_units where name = 'Team ' || g / 2)
        from generate_series(${first}::int, ${2 * first - 1}::int) g`);
    }
    await db.execute(sql`
      insert into org_unit_members (organisation_id, org_unit_id, user_id)
      select ${org}::uuid, n.id, u.id
      from (select id, row_number() over (order by email) as r from users) u
      join org_units n on n.name = 'Team ' || (u.r / 2) % ${TEAMS} + 1`);
  }

  // Not by the id, which is another one in each run: then a small team could have nobody in the group.
  async function addGroup(org: string, name: string, everySecond: number) {
    const [{ id }] = await db
      .insert(schema.groups)
      .values({ organisationId: org, name })
      .returning();
    await db.execute(sql`
      insert into group_members (organisation_id, group_id, user_id)
      select ${org}::uuid, ${id}::uuid, user_id
      from (select user_id, row_number() over (order by created_at) as r from enrolments) e
      where e.r % ${everySecond} = 0`);
    return id;
  }

  const teamNamed = async (name: string) => {
    const { orgUnits } = schema;
    const [team] = await db.select().from(orgUnits).where(eq(orgUnits.name, name));
    return team.id;
  };

  beforeAll(async () => {
    own = await openOwnDatabase(url ?? '', 'learners_of_group');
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
    const [course] = await db
      .insert(schema.courses)
      .values({
        organisationId: org,
        title: 'Safety',
        published: true,
        kind: 'link',
        contentUrl: 'https://example.test/1',
        completionRule: 'on_confirm',
      })
      .returning();
    courseId = course.id;
    await db.execute(sql`
      insert into enrolments (organisation_id, user_id, course_id, created_at)
      select ${org}::uuid, id, ${courseId}::uuid, now() - r * interval '1 minute'
      from (select id, row_number() over (order by email) as r from users) u where r % 2 = 0`);
    await addTeams(org);
    among.large = await addGroup(org, 'Half of them', 2);
    among.small = await addGroup(org, 'March class', LEARNERS / 20);
    among.top = await teamNamed('Team 1');
    among.lowest = await teamNamed(`Team ${TEAMS}`);
    await db.execute(sql`analyze`);
  }, 300_000);
  afterAll(async () => {
    await pool.end();
    await own.drop();
  });

  async function timed(what: string, asked: Partial<CourseLearnersRequest>, limit: number) {
    const start = performance.now();
    const page = await listCourseLearners(db, { scope: everyone, courseId, limit, ...asked });
    const ms = Math.round(performance.now() - start);
    console.info(`${what}, ${limit}: ${page!.items.length} people in ${ms} ms`);
    return { page: page!, ms };
  }

  it.each([
    ['everyone', () => ({}), LEARNERS],
    ['the team at the top', () => ({ unitId: among.top }), LEARNERS],
    ['one of the lowest teams', () => ({ unitId: among.lowest }), null],
    ['a large group', () => ({ groupId: among.large }), LEARNERS / 2],
    ['a small group', () => ({ groupId: among.small }), 20],
    [
      'a large group, for a manager of a team',
      () => ({ groupId: among.large, scope: { ...everyone, units: [among.lowest!] } }),
      null,
    ],
  ])(
    'reads %s in time, a page and a file',
    async (what, asked, count) => {
      const file = await timed(what, asked(), FILE);
      const found = file.page.items.length;
      expect(found).toBeGreaterThan(0);
      expect(found).toBe(count ?? Math.min(found, LEARNERS / 10));
      const { page, ms } = await timed(what, asked(), PAGE);
      expect(page.items).toEqual(file.page.items.slice(0, PAGE));
      expect(ms).toBeLessThan(BUDGET_MS.page);
      expect(file.ms).toBeLessThan(BUDGET_MS.file);
    },
    60_000,
  );
});
