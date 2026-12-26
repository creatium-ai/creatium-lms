import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedCourse } from '../../__tests__/course-seeds.js';
import { openRealPostgres, type RealPostgres } from '../../__tests__/real-postgres.js';
import { seedOrganisation, type TestDb } from '../../__tests__/test-db.js';
import { emailSent, takeEmail } from '../../mail-queue/index.js';
import { dueReminderSettings, enrolments, mailQueue, roleAssignments } from '../../schema.js';
import { queueReminders, readManagerLetter, TEAM_LATE } from '../index.js';
import { monday, team } from './managers.js';

const url = process.env.TEST_POSTGRES_URL;
const PEOPLE = 20_000;
const MANAGERS = 200;
const COURSES = 5;
const LIMIT_MS = 2_000;

let real: RealPostgres;
let db: TestDb;

async function seedTeams(org: string): Promise<void> {
  await db.execute(sql`insert into users (organisation_id, email, status)
    select ${org}, n || '@example.test', 'active' from generate_series(1, ${PEOPLE}::int) n`);
  await db.execute(sql`insert into org_units (organisation_id, name, kind)
    select ${org}, n::text, 'team' from generate_series(1, ${MANAGERS}::int) n`);
  await db.execute(sql`insert into org_unit_members (organisation_id, org_unit_id, user_id)
    select t.organisation_id, t.id, u.id from org_units t
    join (select id, row_number() over () as n from users where organisation_id = ${org}) u
      on t.name = (1 + u.n % ${MANAGERS})::text
    where t.organisation_id = ${org}`);
  await db.execute(sql`insert into role_assignments (organisation_id, org_unit_id, user_id, role)
    select distinct on (org_unit_id) organisation_id, org_unit_id, user_id, 'manager'
    from org_unit_members where organisation_id = ${org} order by org_unit_id, user_id`);
  expect(await db.$count(roleAssignments, sql`organisation_id = ${org}`)).toBe(MANAGERS);
}

async function seedCompany() {
  const org = await seedOrganisation(db);
  await seedTeams(org);
  for (let n = 0; n < COURSES; n++) {
    await seedCourse(db, org);
  }
  // Far enough behind to measure the weekly look without also queuing 100,000 learner reminders.
  await db.execute(sql`insert into enrolments (organisation_id, user_id, course_id, due_at)
    select u.organisation_id, u.id, c.id, now() - interval '30 days' from users u
    join courses c on c.organisation_id = u.organisation_id where u.organisation_id = ${org}`);
  expect(await db.$count(enrolments, sql`organisation_id = ${org}`)).toBe(PEOPLE * COURSES);
  await db.insert(dueReminderSettings).values({
    organisationId: org,
    enabled: true,
    daysBefore: [7, 1],
    daysAfter: [1, 7],
    managersSince: monday(2),
    lookedAt: monday(1),
  });
  await db.execute(sql`analyze`);
  return org;
}

async function timed<T>(what: string, run: () => Promise<T>): Promise<T> {
  const start = performance.now();
  const result = await run();
  const elapsed = performance.now() - start;
  console.info(`${what}: ${Math.round(elapsed)} ms`);
  expect(elapsed, what).toBeLessThan(LIMIT_MS);
  return result;
}

describe.skipIf(!url)('weekly emails on a real Postgres', { timeout: 240_000 }, () => {
  beforeAll(async () => {
    real = await openRealPostgres(url ?? '', 'manager_emails');
    db = real.db as unknown as TestDb;
  });
  afterAll(() => real.close());

  it('queues and sends once across six servers', async () => {
    const { manager, look } = await team(db);
    const server = async () => {
      await look();
      const email = await takeEmail(db, { kinds: [TEAM_LATE] });
      if (email) {
        expect((await readManagerLetter(db, email))?.total).toBe(1);
        await emailSent(db, email);
        return email.userId;
      }
      return undefined;
    };
    const sent = await Promise.all(Array.from({ length: 6 }, server));
    expect(sent.filter(Boolean)).toEqual([manager]);
  });

  it('looks once at 100,000 enrollments and reads one of 200 letters', async () => {
    const org = await seedCompany();
    expect(await timed('weekly look', () => queueReminders(db, org))).toBe(MANAGERS);
    expect(await db.$count(mailQueue, sql`organisation_id = ${org}`)).toBe(MANAGERS);
    const email = await takeEmail(db, { kinds: [TEAM_LATE] });
    const letter = await timed('one manager letter', () => readManagerLetter(db, email!));
    expect(letter?.total).toBe(PEOPLE / MANAGERS - 1);
    expect(letter?.people).toHaveLength(20);
    expect(letter?.people[0].courses).toHaveLength(COURSES);
  });
});
