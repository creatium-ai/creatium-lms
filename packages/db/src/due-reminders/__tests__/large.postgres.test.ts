import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedCourse, unnamed } from '../../__tests__/course-seeds.js';
import { seedAssignment, seedPath } from '../../__tests__/learning-paths.js';
import { openRealPostgres, type RealPostgres } from '../../__tests__/real-postgres.js';
import { seedOrganisation, seedPerson, type TestDb } from '../../__tests__/test-db.js';
import { enrolByHand } from '../../courses/enrol-by-hand.js';
import { emailSent, endOverdueEmails, takeEmail } from '../../mail-queue/index.js';
import * as schema from '../../schema.js';
import { readDueLetter } from '../letter.js';
import { queueReminders } from '../look.js';
import { COURSE_DUE } from '../settings.js';
import { companyWithReminders, giveDue, goBy, remindersOn } from './world.js';

// These need TEST_POSTGRES_URL, a real Postgres whose user may create a database.
const url = process.env.TEST_POSTGRES_URL;
const PEOPLE = 20_000;
const DUE = 5;
const NOT_DUE = 5;
const SERVERS = 6;
// About five seconds on a laptop when all are due on one day. One look for each person, or one
// that compares everyone with everyone, takes minutes.
const STATEMENT_LIMIT_MS = 30_000;

// Without this, dropping the variable from CI would skip the tests below and stay green.
it.runIf(process.env.CI)('has a real Postgres to run on in CI', () => {
  expect(url).toBeTruthy();
});

let real: RealPostgres;
let pool: pg.Pool;
let db: TestDb;

describe.skipIf(!url)('reminders on a real Postgres', { timeout: 240_000 }, () => {
  beforeAll(async () => {
    real = await openRealPostgres(url ?? '', 'due_reminders');
    const { connectionString } = real.pool.options;
    pool = new pg.Pool({ connectionString, max: 12, statement_timeout: STATEMENT_LIMIT_MS });
    db = drizzle(pool, { schema }) as unknown as TestDb;
  });
  afterAll(async () => {
    await pool.end();
    await real.close();
  });

  it('are one email each, however many servers look and send', async () => {
    const { org } = await companyWithReminders(db);
    const people = await Promise.all(
      Array.from({ length: 40 }, () => seedPerson(db, org, { status: 'active' })),
    );
    await Promise.all(
      people.flatMap((userId) => [7, 1, -1].map((day) => giveDue(db, { org, userId }, day))),
    );
    const server = async (): Promise<string[]> => {
      await queueReminders(db, org);
      const told: string[] = [];
      for (let empty = 0; empty < 3;) {
        const email = await takeEmail(db, { kinds: [COURSE_DUE] });
        if (!email) {
          empty += 1;
          await new Promise((resolve) => setTimeout(resolve, 200));
          continue;
        }
        expect((await readDueLetter(db, email))?.courses).toHaveLength(3);
        await emailSent(db, email);
        told.push(email.userId);
      }
      return told;
    };
    const told = (await Promise.all(Array.from({ length: SERVERS }, server))).flat();
    expect(told.sort()).toEqual([...people].sort());
  });

  describe('of a company with many people', manyPeople);
});

async function seedCompany(): Promise<string> {
  const org = await seedOrganisation(db);
  await remindersOn(db, org);
  await real.pool.query(
    `insert into users (organisation_id, email, status)
      select $1::uuid, gen_random_uuid() || '@example.test', 'active'
      from generate_series(1, $2::int)`,
    [org, PEOPLE],
  );
  const courseIds: string[] = [];
  for (let n = 0; n < DUE + NOT_DUE; n += 1) {
    const rule = { organisationId: org, kind: 'organisation' } as const;
    const courseId = await seedCourse(db, org);
    // The learning path asks for the first one sooner than its own day.
    const dueDays = n > 0 && n < DUE ? 7 : 30;
    await real.db.insert(schema.enrolmentRules).values({ ...rule, courseId, dueDays });
    courseIds.push(courseId);
  }
  expect(await db.$count(schema.enrolments, sql`organisation_id = ${org}`)).toBe(
    PEOPLE * (DUE + NOT_DUE),
  );
  await real.pool.query('analyze');
  // Not analyzed, as right after somebody gave the path to all.
  const path = await seedPath(db, org, [courseIds[0]]);
  await seedAssignment(db, org, path, { kind: 'organisation' }, { dueDays: 7 });
  return org;
}

const timed = async <T>(what: string, run: () => Promise<T>): Promise<T> => {
  const started = Date.now();
  const result = await run();
  console.info(`${what}: ${Date.now() - started} ms`);
  return result;
};

function manyPeople() {
  let org: string;

  beforeAll(async () => {
    org = await seedCompany();
  }, 240_000);

  const lookAgain = async (what: string) => {
    await goBy(db, org);
    return timed(what, () => queueReminders(db, org));
  };

  it('looks at all of them in one go, while somebody is enrolled', async () => {
    const looking = timed('all due on one day', () => queueReminders(db, org));
    await new Promise((resolve) => setTimeout(resolve, 300));
    const userId = await seedPerson(db, org, { status: 'active' });
    const courseId = await seedCourse(db, org);
    await timed('enrolled meanwhile', () => enrolByHand(db, unnamed(org), { courseId, userId }));
    expect(await db.$count(schema.mailQueue, sql`organisation_id = ${org}`)).toBe(0);
    expect(await looking).toBe(PEOPLE * DUE);
    expect(await lookAgain('an hour later')).toBeLessThanOrEqual(DUE);
    await timed('looked for what is over', () => endOverdueEmails(db, [COURSE_DUE]));
    const email = await timed('taken', () => takeEmail(db, { kinds: [COURSE_DUE] }));
    const letter = await timed('read', () => readDueLetter(db, email!));
    expect(letter?.courses).toHaveLength(DUE);
    await db.execute(sql`update mail_queue set state = 'sent', ended_at = now()`);
    expect(await lookAgain('once all were sent')).toBeLessThanOrEqual(DUE);
  });

  it('fills an empty, analyzed queue within the statement time limit', async () => {
    await real.pool.query('truncate mail_queue; analyze mail_queue');
    expect(await lookAgain('empty queue')).toBeGreaterThanOrEqual(PEOPLE * DUE);
  });
}
