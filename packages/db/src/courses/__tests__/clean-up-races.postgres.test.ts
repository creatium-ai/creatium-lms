import { and, eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { openRealPostgres, type RealPostgres } from '../../__tests__/real-postgres.js';
import { type AuditActor } from '../../audit.js';
import { setCompanyClosed } from '../../companies/changes.js';
import * as schema from '../../schema.js';
import { type Database } from '../../sign-in.js';
import { deleteCourse } from '../delete.js';
import { deleteOldCourses } from '../delete-for-good.js';
import { restoreCourse } from '../restore.js';

const { auditEvents, courseModules, courses, organisations } = schema;

// These need TEST_POSTGRES_URL: the in-process database has one connection, so nobody ever waits.
const url = process.env.TEST_POSTGRES_URL;

it.runIf(process.env.CI)('has a real Postgres to run on in CI', () => {
  expect(url).toBeTruthy();
});

describe.skipIf(!url)(
  'a change beside the clean-up of deleted courses, on real Postgres',
  { timeout: 120_000 },
  () => {
    let pg: RealPostgres;
    let db: Database;
    let actor: AuditActor;
    let slug: string;
    const thrown: unknown[] = [];

    beforeAll(async () => {
      pg = await openRealPostgres(url ?? '', 'clean_up_races');
      db = pg.db as unknown as Database;
    });
    afterAll(() => pg.close());
    beforeEach(async () => {
      thrown.length = 0;
      slug = crypto.randomUUID();
      const [company] = await db.insert(organisations).values({ name: slug, slug }).returning();
      actor = { organisationId: company.id, id: null, requestId: null };
    });

    const deletedAgo = async (days: number): Promise<string> => {
      const { organisationId } = actor;
      const deletedAt = sql`now() - make_interval(days => ${days})`;
      const values = { organisationId, title: 'Old', hasModules: true, deletedAt };
      const [{ id: courseId }] = await db.insert(courses).values(values).returning();
      await db
        .insert(courseModules)
        .values({ organisationId, courseId, title: 'One', position: 0 });
      return courseId;
    };
    const cleanUp = () => deleteOldCourses(db, (_course, error) => thrown.push(error));
    const isThere = async (id: string) => (await db.$count(courses, eq(courses.id, id))) === 1;
    const wentForGood = (id: string) =>
      db.$count(
        auditEvents,
        and(eq(auditEvents.targetId, id), eq(auditEvents.action, 'course.deleted_for_good')),
      );
    /** A second connection that has done this and not said yet that it is final. */
    async function openWork(text: string, values: unknown[]) {
      const other = await pg.pool.connect();
      await other.query('begin');
      await other.query(text, values);
      return async () => {
        await other.query('commit');
        other.release();
      };
    }
    async function untilWaiting(count: number): Promise<void> {
      await expect
        .poll(
          async () =>
            (
              await pg.pool.query<{ waiting: number }>(
                `select count(*)::int as waiting from pg_stat_activity
                 where datname = current_database() and wait_event_type = 'Lock'`,
              )
            ).rows[0].waiting,
          { timeout: 5_000, interval: 10 },
        )
        .toBe(count);
    }
    /** The clean-up waits for someone in the module of its first course. */
    const holdModuleOf = (courseId: string) =>
      openWork('select id from course_modules where course_id = $1 for update', [courseId]);

    it('gives one 30 days again that was restored and deleted while others were worked on', async () => {
      const [first, second] = [await deletedAgo(40), await deletedAgo(35)];
      const release = await holdModuleOf(first);
      const cleaning = cleanUp();
      await untilWaiting(1);
      await restoreCourse(db, actor, second);
      expect(await deleteCourse(db, actor, second)).toBe('deleted');
      await release();

      expect(await cleaning).toBe(1);
      expect([await isThere(first), await isThere(second)]).toEqual([false, true]);
      expect([await wentForGood(second), thrown]).toEqual([0, []]);
      expect((await restoreCourse(db, actor, second)).status).toBe('restored');
    });

    it('waits for a company that is being closed, and then leaves its courses', async () => {
      const id = await deletedAgo(40);
      const close = await openWork('update organisations set closed_at = now() where slug = $1', [
        slug,
      ]);
      const cleaning = cleanUp();
      await untilWaiting(1);
      await close();

      expect(await cleaning).toBe(0);
      expect([await isThere(id), await wentForGood(id), thrown]).toEqual([true, 0, []]);
      await setCompanyClosed(db, slug, false);
      expect((await restoreCourse(db, actor, id)).status).toBe('restored');
    });

    it('lets a course go before its company closes, when it was at it first', async () => {
      const [first, second] = [await deletedAgo(40), await deletedAgo(35)];
      const release = await holdModuleOf(first);
      const cleaning = cleanUp();
      await untilWaiting(1);
      const closing = setCompanyClosed(db, slug, true);
      await untilWaiting(2);
      await release();

      expect(await closing).toBe('changed');
      // The company closes as soon as the first is gone, so the second may or may not go before it.
      expect(await cleaning).toBe(1 + (await wentForGood(second)));
      expect([await isThere(first), thrown]).toEqual([false, []]);
    });
  },
);
