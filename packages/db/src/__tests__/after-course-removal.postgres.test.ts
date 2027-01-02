import { and, eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  confirmCompletion,
  enrol,
  launchCourse,
  launchItem,
  removeEnrolment,
} from '../courses/index.js';
import { publishModules } from '../courses/modules/publish.js';
import { giveOwedCourses } from '../enrolment-rules/index.js';
import * as schema from '../schema.js';
import { type Database } from '../sign-in.js';
import { finishedAt, hideItem, seedInModules } from './course-item-seeds.js';
import { seedCourse, unnamed } from './course-seeds.js';
import { joinGroup, seedRule, standing } from './enrolment-rules.js';
import { seedGroup } from './groups.js';
import { openRealPostgres, type RealPostgres } from './real-postgres.js';
import { seedOrganisation, seedPerson, type TestDb } from './test-db.js';

// Two writers at once need TEST_POSTGRES_URL, a real Postgres whose user may create a database.
const url = process.env.TEST_POSTGRES_URL;
const { enrolments, groupMembers } = schema;

it.runIf(process.env.CI)('has a real Postgres to run on in CI', () => {
  expect(url).toBeTruthy();
});

describe.skipIf(!url)('losing the first course at the moment it is finished', () => {
  let pg: RealPostgres;
  let db: Database;
  let seeds: TestDb;
  let org: string;
  let first: string;
  let next: string;
  let userId: string;

  beforeAll(async () => {
    pg = await openRealPostgres(url ?? '', 'after_course_removal');
    db = pg.db as unknown as Database;
    seeds = pg.db as unknown as TestDb;
  }, 60_000);
  afterAll(() => pg?.close());

  beforeEach(async () => {
    org = await seedOrganisation(seeds);
    first = await seedCourse(seeds, org, { completionRule: 'on_confirm' });
    next = await seedCourse(seeds, org);
    await seedRule(seeds, org, next, { kind: 'course', afterCourseId: first });
    userId = await seedPerson(seeds, org, { status: 'active' });
  });

  /** Runs `work` while the rules of the company are being applied, until `then` is over. */
  async function whileItWaits(work: () => Promise<unknown>, then: () => Promise<unknown>) {
    const client = await pg.pool.connect();
    await client.query('begin');
    await client.query('select enrolment_rules_lock($1)', [org]);
    const waiting = work();
    await vi.waitFor(async () => {
      const { rows } = await pg.pool.query(
        `select 1 from pg_stat_activity
         where datname = current_database() and wait_event_type = 'Lock'`,
      );
      expect(rows).toHaveLength(1);
    });
    await then();
    await client.query('commit');
    client.release();
    await waiting;
  }

  /** Starts the first course, and gives what finishes it. */
  async function started() {
    const launched = await launchCourse(db, { organisationId: org, userId, courseId: first });
    const attemptId = launched.status === 'launched' ? launched.attempt.id : '';
    return async () => {
      const done = await confirmCompletion(db, { organisationId: org, userId, attemptId });
      expect(done.status).toBe('ok');
    };
  }

  const byHand = async () => {
    const seat = { organisationId: org, userId, courseId: first };
    await enrol(db, seat);
    return () => removeEnrolment(db, seat);
  };
  const byGroup = async () => {
    const group = await seedGroup(seeds, org);
    await joinGroup(seeds, { organisationId: org, userId }, group);
    await seedRule(seeds, org, first, { kind: 'group', groupId: group });
    return async () => {
      await pg.db.delete(groupMembers).where(eq(groupMembers.groupId, group));
    };
  };

  it.each([
    ['by hand', byHand, true],
    // Finished, it stays theirs: a rule takes only what is not.
    ['with a rule', byGroup, null],
  ])(
    'counts as finishing it first, when the removal %s had to wait',
    async (_how, enrolled, isInOrder) => {
      const remove = await enrolled();
      const finish = await started();

      await whileItWaits(remove, finish);

      const mine = and(eq(enrolments.userId, userId), eq(enrolments.courseId, first));
      const [row] = await pg.db
        .select({ isInOrder: sql<boolean | null>`completed_at <= removed_at` })
        .from(enrolments)
        .where(mine);
      expect(row).toEqual({ isInOrder });
      await giveOwedCourses(db, org, { all: true });
      expect(await standing(seeds, next)).toEqual([userId]);
    },
  );

  it('is not finishing it, when an author’s change that began earlier finishes them after it', async () => {
    const who = await seedInModules(seeds, org, [{}, {}]);
    const { courseId, items } = who;
    await seedRule(seeds, org, next, { kind: 'course', afterCourseId: courseId });
    const place = { organisationId: org, userId: who.userId };
    const launched = await launchItem(db, { ...place, courseId, itemId: items[0] });
    const attemptId = launched.status === 'launched' ? launched.attempt.id : '';
    await confirmCompletion(db, { ...place, attemptId });
    await hideItem(db, items[1]);

    // The person is taken off between the start of the author's transaction and its first lock.
    const slow = new Proxy(db, {
      get: (target, key) =>
        key === 'transaction'
          ? (work: Parameters<Database['transaction']>[0]) =>
              target.transaction(async (tx) => {
                await tx.execute(sql`select 1`);
                await removeEnrolment(db, { ...place, courseId });
                return work(tx);
              })
          : (Reflect.get(target, key) as unknown),
    });
    expect(await publishModules(slow, unnamed(org), courseId)).toMatchObject({ finished: 1 });

    expect(await finishedAt(db, who.id)).toBeInstanceOf(Date);
    await giveOwedCourses(db, org, { all: true });
    expect(await standing(seeds, next)).toEqual([]);
  });
});
