import { setTimeout as sleep } from 'node:timers/promises';
import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedCourse } from '../../__tests__/course-seeds.js';
import { openRealPostgres, type RealPostgres } from '../../__tests__/real-postgres.js';
import { seedOrganisation, seedPerson, seedUnit, type TestDb } from '../../__tests__/test-db.js';
import { emailSent, endOverdueEmails, takeEmail } from '../../mail-queue/index.js';
import * as schema from '../../schema.js';
import { queueReminders, readManagerLetter, TEAM_LATE } from '../index.js';
import { monday, team } from './managers.js';

const { dueReminderSettings, enrolments, mailQueue, roleAssignments } = schema;

const url = process.env.TEST_POSTGRES_URL;
const PEOPLE = 20_000;
const MANAGERS = 200;
const COURSES = 5;
const SERVERS = 6;
const TEAMS = 30;
// Under a second on a laptop. One look for each manager, or one that compares everyone with
// everyone, takes minutes.
const LIMIT_MS = 20_000;

const ACTIVE = { status: 'active' } as const;

let real: RealPostgres;
let db: TestDb;

/** Many teams of one company, each with its own manager and one late person. */
async function teams() {
  const { org, manager, look, role, join, give } = await team(db);
  const managers = [manager];
  while (managers.length < TEAMS) {
    const unit = await seedUnit(db, org);
    const [other, late] = [await seedPerson(db, org, ACTIVE), await seedPerson(db, org, ACTIVE)];
    await role(other, 'manager', unit);
    await join(late, unit);
    await give(late, 'Safety');
    managers.push(other);
  }
  return { org, managers, look };
}

/** A server whose connection ends while it adds the emails. */
async function dieWhileLooking(org: string, meanwhile: () => Promise<void>): Promise<void> {
  const { connectionString } = real.pool.options;
  const pool = new pg.Pool({ connectionString, max: 1, application_name: 'dies' });
  pool.on('connect', (client) => client.on('error', () => undefined));
  pool.on('error', () => undefined);
  const blocker = await real.pool.connect();
  try {
    await blocker.query('begin; lock table mail_queue in share mode');
    const look = queueReminders(drizzle(pool, { schema }) as unknown as TestDb, org).then(
      () => 'done',
      () => 'died',
    );
    const waits = `select pid from pg_stat_activity
      where datname = current_database() and application_name = 'dies' and wait_event_type = 'Lock'`;
    await expect.poll(async () => (await real.pool.query(waits)).rowCount).toBe(1);
    // If it waited for the lock, nothing would ever end here.
    const waited = sleep(10_000).then(() => Promise.reject(new Error('The others wait for it')));
    await Promise.race([meanwhile(), waited]);
    await real.pool.query(`select pg_terminate_backend(pid) from (${waits}) w`);
    expect(await look).toBe('died');
  } finally {
    await blocker.query('rollback');
    blocker.release();
    await pool.end();
  }
}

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

  it('queues and sends once to each manager across six servers', async () => {
    const { org, managers, look } = await teams();
    const server = async () => {
      await look();
      const told: string[] = [];
      for (let empty = 0; empty < 3;) {
        const email = await takeEmail(db, { kinds: [TEAM_LATE] });
        if (!email) {
          empty += 1;
          await sleep(100);
          continue;
        }
        expect((await readManagerLetter(db, email))?.total).toBe(1);
        await emailSent(db, email);
        told.push(email.userId);
      }
      return told;
    };
    const told = (await Promise.all(Array.from({ length: SERVERS }, server))).flat();
    expect(told.sort()).toEqual([...managers].sort());
    expect(await db.$count(mailQueue, sql`organisation_id = ${org}`)).toBe(TEAMS);
  });

  it('loses and repeats nothing when a server dies while it looks, and another after it took one', async () => {
    const { org, managers, look } = await teams();
    await dieWhileLooking(org, async () => {
      // The others do not wait for it.
      expect(await look()).toBe(0);
    });
    expect(await db.$count(mailQueue, sql`organisation_id = ${org}`)).toBe(0);
    expect(await look()).toBe(TEAMS);
    const lost = await takeEmail(db, { kinds: [TEAM_LATE] });
    await db.execute(sql`update mail_queue set send_at = now() - interval '1 second'
      where claim = ${lost?.claim}`);
    expect(await endOverdueEmails(db, [TEAM_LATE])).toMatchObject([
      { userId: lost?.userId, state: 'unsure', failure: 'STOPPED' },
    ]);
    const others: string[] = [];
    for (let email; (email = await takeEmail(db, { kinds: [TEAM_LATE] }));) {
      await emailSent(db, email);
      others.push(email.userId);
    }
    expect([...others, lost?.userId].sort()).toEqual([...managers].sort());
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
