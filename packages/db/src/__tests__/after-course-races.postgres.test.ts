import { and, eq, isNull } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { setCompanyClosed } from '../companies/changes.js';
import { confirmCompletion, deleteCourse, enrol, launchCourse } from '../courses/index.js';
import {
  companiesOwedCourses,
  createEnrolmentRule,
  deleteEnrolmentRule,
  giveCoursesAfter,
  giveOwedCourses,
} from '../enrolment-rules/index.js';
import * as schema from '../schema.js';
import { type Database } from '../sign-in.js';
import { seedCourse, unnamed } from './course-seeds.js';
import { finishCourse, seedRule } from './enrolment-rules.js';
import { openRealPostgres, type RealPostgres } from './real-postgres.js';
import { seedPerson, type TestDb } from './test-db.js';

// Two writers at once need TEST_POSTGRES_URL, a real Postgres whose user may create a database.
const url = process.env.TEST_POSTGRES_URL;
const ROUNDS = 15;
const { enrolmentRules, enrolments, organisations } = schema;

describe.skipIf(!url)(
  'a course after a course, with two writers at once, on real Postgres',
  { timeout: 120_000 },
  () => {
    let pg: RealPostgres;
    let db: Database;
    let seeds: TestDb;
    let org: string;
    let slug: string;
    let first: string;
    let next: string;

    beforeAll(async () => {
      pg = await openRealPostgres(url ?? '', 'after_course_races');
      db = pg.db as unknown as Database;
      seeds = pg.db as unknown as TestDb;
    });

    afterAll(async () => {
      await pg.close();
    });

    beforeEach(async () => {
      slug = `c-${crypto.randomUUID()}`;
      [{ id: org }] = await pg.db.insert(organisations).values({ name: 'Mine', slug }).returning();
      [first, next] = await twoCourses();
    });

    const twoCourses = async () => [
      await seedCourse(seeds, org, { completionRule: 'on_confirm' }),
      await seedCourse(seeds, org),
    ];
    const save = (courseId = next, afterCourseId = first) =>
      createEnrolmentRule(db, unnamed(org), {
        courseId,
        target: { kind: 'course', afterCourseId },
      });
    const people = (count: number) =>
      Promise.all(
        Array.from({ length: count }, () => seedPerson(seeds, org, { status: 'active' })),
      );
    const nudge = (userId: string, courseId = first) =>
      giveCoursesAfter(db, { organisationId: org, userId, courseId });
    /** What a request does: the completion is saved, and the nudge follows. */
    const finish = async (userId: string, courseId = first) => {
      await finishCourse(seeds, { organisationId: org, userId, courseId });
      return nudge(userId, courseId);
    };
    const look = () => giveOwedCourses(db, org, { all: false });
    const standing = async (courseId = next): Promise<string[]> =>
      (
        await pg.db
          .select({ userId: enrolments.userId })
          .from(enrolments)
          .where(and(eq(enrolments.courseId, courseId), isNull(enrolments.removedAt)))
      )
        .map(({ userId }) => userId)
        .sort();

    /** Another connection in the middle of a change, until `end`. */
    async function inTheMiddleOf(text: string, values: unknown[]) {
      const client = await pg.pool.connect();
      await client.query('begin');
      await client.query(text, values);
      return {
        end: async () => {
          await client.query('commit');
          client.release();
        },
      };
    }
    const applying = () => inTheMiddleOf('select enrolment_rules_lock($1)', [org]);
    async function atOnce<T>(work: Promise<T>): Promise<T> {
      const late = new Promise<never>((_done, fail) => {
        setTimeout(() => fail(new Error('it waited')), 4000).unref();
      });
      return Promise.race([work, late]);
    }

    it('gives everyone the course when the rule is saved while they finish', async () => {
      for (let round = 0; round < ROUNDS; round += 1) {
        const [before, after] = await twoCourses();
        const learners = await people(5);

        await Promise.all([save(after, before), ...learners.map((id) => finish(id, before))]);
        await look();

        expect(await standing(after)).toEqual(learners.sort());
        expect(await companiesOwedCourses(db, { all: true })).not.toContain(org);
      }
    });

    it('leaves nobody with the course of a rule that is removed while they finish', async () => {
      for (let round = 0; round < ROUNDS; round += 1) {
        const [before, after] = await twoCourses();
        const saved = await save(after, before);
        const ruleId = 'rule' in saved ? saved.rule.id : '';
        const learners = await people(5);

        await Promise.all([
          ...learners.map((id) => finish(id, before)),
          deleteEnrolmentRule(db, unnamed(org), { courseId: after, ruleId }),
          look(),
        ]);
        await look();

        expect(await standing(after)).toEqual([]);
      }
    });

    it('makes one rule when two admins save the same one at once', async () => {
      for (let round = 0; round < ROUNDS; round += 1) {
        const [before, after] = await twoCourses();
        const saved = await Promise.all([save(after, before), save(after, before)]);
        expect(saved.map(({ status }) => status).sort()).toEqual(['created', 'exists']);
        expect(await pg.db.$count(enrolmentRules, eq(enrolmentRules.courseId, after))).toBe(1);
      }
    });

    it('refuses one of two rules that close a circle together', async () => {
      for (let round = 0; round < ROUNDS; round += 1) {
        const [one, two] = await twoCourses();
        const saved = await Promise.all([save(one, two), save(two, one)]);
        expect(saved.map(({ status }) => status).sort()).toEqual(['circle', 'created']);
      }
    });

    it('lets a learner finish while rules are being applied, and the look gives the course', async () => {
      await save();
      const [userId] = await people(1);
      await enrol(db, { organisationId: org, userId, courseId: first });
      const launched = await launchCourse(db, { organisationId: org, userId, courseId: first });
      const attemptId = launched.status === 'launched' ? launched.attempt.id : '';
      const busy = await applying();

      const done = await atOnce(confirmCompletion(db, { organisationId: org, userId, attemptId }));
      expect(done.status).toBe('ok');
      expect(await atOnce(nudge(userId))).toEqual({ status: 'busy' });
      expect(await atOnce(look())).toEqual({ status: 'busy' });
      await busy.end();

      expect(await look()).toEqual({ status: 'applied', given: 1 });
      expect(await standing()).toEqual([userId]);
    });

    it('gives each person once when two servers look at the same time', async () => {
      for (let round = 0; round < ROUNDS; round += 1) {
        const [before, after] = await twoCourses();
        await seedRule(seeds, org, after, { kind: 'course', afterCourseId: before });
        const learners = await people(5);
        for (const userId of learners) {
          await finishCourse(seeds, { organisationId: org, userId, courseId: before });
        }

        const given = await Promise.all([look(), look(), look()]);

        expect(
          given.reduce((all, one) => all + (one.status === 'applied' ? one.given : 0), 0),
        ).toBe(5);
        expect(await standing(after)).toEqual(learners.sort());
      }
    });

    it('gives nothing in a company that closes in between', async () => {
      await save();
      const [userId] = await people(1);
      await finishCourse(seeds, { organisationId: org, userId, courseId: first });
      expect(await companiesOwedCourses(db, { all: false })).toContain(org);
      const closing = await inTheMiddleOf(
        'update organisations set closed_at = clock_timestamp() where id = $1',
        [org],
      );

      expect(await atOnce(nudge(userId))).toEqual({ status: 'busy' });
      expect(await atOnce(look())).toEqual({ status: 'busy' });
      await closing.end();
      expect(await look()).toEqual({ status: 'closed' });
      expect(await standing()).toEqual([]);

      await setCompanyClosed(db, slug, false);
      expect(await look()).toEqual({ status: 'applied', given: 1 });
    });

    it('lets the first course be deleted while a rule for it is saved, without a deadlock', async () => {
      for (let round = 0; round < ROUNDS; round += 1) {
        const [before, after] = await twoCourses();
        const [saved, deleted] = await Promise.all([
          save(after, before),
          deleteCourse(db, unnamed(org), before),
        ]);
        expect(deleted).toBe('deleted');
        expect(['created', 'target_not_found']).toContain(saved.status);
        expect(await pg.db.$count(enrolmentRules, eq(enrolmentRules.courseId, after))).toBe(0);
      }
    });
  },
);
