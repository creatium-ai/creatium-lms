import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { openRealPostgres, type RealPostgres } from '../../../__tests__/real-postgres.js';
import { type AuditActor } from '../../../audit.js';
import * as schema from '../../../schema.js';
import { type Database } from '../../../sign-in.js';
import { type CourseRow } from '../../content-values.js';
import { deleteCourse } from '../../delete.js';
import { copyCourse } from '../index.js';

const { courseModules, courses, organisations } = schema;

// These need TEST_POSTGRES_URL: the in-process database has one connection, so nobody ever waits.
const url = process.env.TEST_POSTGRES_URL;

it.runIf(process.env.CI)('has a real Postgres to run on in CI', () => {
  expect(url).toBeTruthy();
});

describe.skipIf(!url)(
  'a copy beside the deletion of its course, on real Postgres',
  { timeout: 120_000 },
  () => {
    let pg: RealPostgres;
    let db: Database;
    let actor: AuditActor;
    let id: string;

    beforeAll(async () => {
      pg = await openRealPostgres(url ?? '', 'copy_races');
      db = pg.db as unknown as Database;
    });
    afterAll(() => pg.close());
    beforeEach(async () => {
      const slug = crypto.randomUUID();
      const [company] = await db.insert(organisations).values({ name: slug, slug }).returning();
      const organisationId = company.id;
      actor = { organisationId, id: null, requestId: null };
      const values = { organisationId, title: 'Fire safety', hasModules: true };
      [{ id }] = await db.insert(courses).values(values).returning();
      const module = { organisationId, courseId: id, title: 'Find the exits', position: 0 };
      await db.insert(courseModules).values(module);
    });

    const titles = async () => {
      const mine = eq(courses.organisationId, actor.organisationId);
      return (await db.select().from(courses).where(mine)).map(({ title }) => title).sort();
    };
    /** A second connection that has done this and not said yet that it is final. */
    async function openWork(text: string, values: unknown[] = []) {
      const other = await pg.pool.connect();
      await other.query('begin');
      await other.query(text, values);
      return async () => {
        await other.query('commit');
        other.release();
      };
    }
    async function untilWaiting(count: number): Promise<void> {
      const waiting = async () =>
        (
          await pg.pool.query<{ waiting: number }>(
            `select count(*)::int as waiting from pg_stat_activity
             where datname = current_database() and wait_event_type = 'Lock'`,
          )
        ).rows[0].waiting;
      await expect.poll(waiting, { timeout: 5_000, interval: 10 }).toBe(count);
    }

    it('is not made when the course is deleted while the copy waits for it', async () => {
      const finish = await openWork('update courses set deleted_at = now() where id = $1', [id]);
      const copying = copyCourse(db, actor, id);
      await untilWaiting(1);
      await finish();
      expect(await copying).toBeUndefined();
      expect(await titles()).toEqual(['Fire safety']);
    });

    it('is whole when it was first, and the deletion waits for it', async () => {
      // The copy reads the modules after it holds the course.
      const finish = await openWork('lock table course_modules in access exclusive mode');
      const copying = copyCourse(db, actor, id);
      await untilWaiting(1);
      const deleting = deleteCourse(db, actor, id);
      await untilWaiting(2);
      await finish();

      const { course: copy } = (await copying) as { course: CourseRow };
      expect(copy).toMatchObject({ title: 'Copy of Fire safety', deletedAt: null });
      expect(await deleting).toBe('deleted');
      const ofCopy = eq(courseModules.courseId, copy.id);
      expect(await db.$count(courseModules, ofCopy)).toBe(1);
      expect(await titles()).toEqual(['Copy of Fire safety', 'Fire safety']);
    });
  },
);
