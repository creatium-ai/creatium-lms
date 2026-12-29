import { and, eq, inArray, isNotNull, sql } from 'drizzle-orm';
import { type PgTable } from 'drizzle-orm/pg-core';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { seedGroup } from '../../__tests__/groups.js';
import { openRealPostgres, type RealPostgres } from '../../__tests__/real-postgres.js';
import { type AuditActor } from '../../audit.js';
import { createEnrolmentRule } from '../../enrolment-rules/index.js';
import { createPath, setPathCourses } from '../../learning-paths/index.js';
import * as schema from '../../schema.js';
import { type Database } from '../../sign-in.js';
import { startVideoUpload } from '../../videos/uploads.js';
import { setPublished } from '../authoring.js';
import { deleteCourse } from '../delete.js';
import { deleteCourseForGood, deleteOldCourses } from '../delete-for-good.js';
import { enrol } from '../enrolments.js';
import { saveCourseModules } from '../modules/index.js';
import { lastDeletionOf } from '../last-deletion.js';
import { timeText } from '../raw.js';
import { restoreCourse } from '../restore.js';

const { auditEvents, courseItems, courses, enrolmentRules, enrolments } = schema;
const { learningPathCourses, organisations, users, videos } = schema;

// These need TEST_POSTGRES_URL: the in-process database has one connection, so no two writers.
const url = process.env.TEST_POSTGRES_URL;
const ROUNDS = 20;
const LINK = {
  kind: 'link',
  contentUrl: 'https://example.test/page',
  completionRule: 'on_confirm',
} as const;

it.runIf(process.env.CI)('has a real Postgres to run on in CI', () => {
  expect(url).toBeTruthy();
});

describe.skipIf(!url)(
  'deleting a course while someone else works on it, on real Postgres',
  { timeout: 180_000 },
  () => {
    let pg: RealPostgres;
    let db: Database;
    let actor: AuditActor & { id: string };

    beforeAll(async () => {
      pg = await openRealPostgres(url ?? '', 'deleted_courses_races');
      db = pg.db as unknown as Database;
    });
    afterAll(() => pg.close());
    beforeEach(async () => {
      const name = crypto.randomUUID();
      const [org] = await db.insert(organisations).values({ name }).returning();
      const id = await newPerson(org.id);
      actor = { organisationId: org.id, id, requestId: null };
    });

    async function newPerson(organisationId: string): Promise<string> {
      const id = crypto.randomUUID();
      const email = `${id}@example.test`;
      const values = { id, organisationId, email, displayName: 'Someone', status: 'active' };
      await db.insert(users).values(values as typeof users.$inferInsert);
      return id;
    }
    const newCourses = async (values: Partial<typeof courses.$inferInsert> = LINK) => {
      const { organisationId } = actor;
      const rows = Array.from({ length: ROUNDS }, (_, i) => ({
        organisationId,
        title: `Course ${i}`,
        ...values,
      }));
      return (await db.insert(courses).values(rows).returning()).map(({ id }) => id);
    };
    /** Each course deleted, and at the same moment worked on. */
    const beside = <T>(ids: string[], work: (id: string) => Promise<T>) =>
      Promise.all(
        ids.flatMap((id, i) => {
          const both = [() => deleteCourse(db, actor, id), () => work(id)];
          // Whoever asks first gets the lock more often, so both have their turn.
          return (i % 2 === 0 ? both : both.reverse()).map((one) => one());
        }),
      );
    /** How many rows of a table name a course that is deleted. */
    const left = (table: PgTable & { courseId: typeof enrolments.courseId }, more = sql`true`) => {
      const gone = db.select({ id: courses.id }).from(courses).where(isNotNull(courses.deletedAt));
      return db.$count(table, and(inArray(table.courseId, gone), more));
    };

    it('either enrols or deletes', async () => {
      const ids = await newCourses();
      const { organisationId, id: userId } = actor;
      const done = await beside(ids, async (courseId) => {
        return (await enrol(db, { organisationId, courseId, userId })).status;
      });
      expect(await left(enrolments)).toBe(0);
      const count = (what: unknown) => done.filter((one) => one === what).length;
      expect(count('deleted')).toBe(count('course_not_found'));
      expect(count('has_enrolments')).toBe(count('enrolled'));
      expect(count('deleted') + count('enrolled')).toBe(ROUNDS);
    });

    it('waits for an enrolment that is not final yet, and then stays', async () => {
      const [courseId] = await newCourses();
      const { organisationId, id: userId } = actor;
      const { deleting } = await db.transaction(async (tx) => {
        expect((await enrol(tx, { organisationId, courseId, userId })).status).toBe('enrolled');
        const deleting = deleteCourse(db, actor, courseId);
        // Long enough for it to be done, if nothing held it up.
        await new Promise((resolve) => setTimeout(resolve, 500));
        return { deleting };
      });
      expect(await deleting).toBe('has_enrolments');
    });

    it('leaves no rule that names a deleted course', async () => {
      const groupId = await seedGroup(pg.db as never, actor.organisationId);
      const target = { kind: 'group', groupId } as const;
      await beside(await newCourses(), (courseId) =>
        createEnrolmentRule(db, actor, { courseId, target }),
      );
      expect(await left(enrolmentRules)).toBe(0);
    });

    it('knows the last of two deletions, though it had begun before the first', async () => {
      const [courseId] = await newCourses();
      const groupId = await seedGroup(pg.db as never, actor.organisationId);
      const target = { kind: 'group', groupId } as const;
      const last = () => lastDeletionOf(db, { organisationId: actor.organisationId, courseId });
      const first = await db.transaction(async (tx) => {
        // It has begun, and has not come to the locks yet.
        await tx.execute(sql`select now()`);
        await createEnrolmentRule(db, actor, { courseId, target });
        expect(await deleteCourse(db, actor, courseId)).toBe('deleted');
        const restored = await restoreCourse(db, actor, courseId);
        expect(restored).toMatchObject({ lost: { enrolmentRules: 1 } });
        const seen = await last();
        expect(await deleteCourse(tx, actor, courseId)).toBe('deleted');
        return seen;
      });
      expect(await last()).not.toBe(first);
      const restored = await restoreCourse(db, actor, courseId);
      expect(restored).toMatchObject({ lost: { enrolmentRules: 0 } });
    });

    it('leaves no path that names a deleted course', async () => {
      await beside(await newCourses(), async (courseId) => {
        const path = await createPath(db, actor, { title: courseId, description: null });
        const pathId = path.id;
        return setPathCourses(db, actor, { pathId, courseIds: [courseId], mayEnrol: true });
      });
      expect(await left(learningPathCourses)).toBe(0);
    });

    it('leaves no open upload for a deleted course', async () => {
      const limits = { maxBytes: 1000, partSize: 8 * 1024 * 1024 };
      const open = { openPerCourse: 3, openPerOrganisation: 1000 };
      await beside(await newCourses(), (courseId) =>
        startVideoUpload(
          db,
          actor,
          { courseId, fileName: 'a.mp4', byteSize: 10 },
          { ...limits, ...open },
        ),
      );
      const uploads = videos as typeof videos & { courseId: typeof enrolments.courseId };
      expect(await left(uploads, eq(videos.state, 'uploading'))).toBe(0);
    });

    it('publishes or deletes, and never both', async () => {
      const ids = await newCourses();
      await beside(ids, (id) => setPublished(db, actor, id, true));
      const rows = await db.select().from(courses).where(inArray(courses.id, ids));
      expect(rows.filter((row) => row.published && row.deletedAt)).toEqual([]);
    });

    it('keeps what a save wrote before the delete, and refuses one after it', async () => {
      const ids = await newCourses({ hasModules: true });
      const content = { ...LINK, durationSeconds: null };
      const item = { title: 'New', description: null, content };
      const saves = new Map<string, string>();
      await beside(ids, async (courseId) => {
        const modules = [{ title: 'New', items: [item] }];
        const saved = await saveCourseModules(db, actor, { courseId, revision: 0, modules });
        saves.set(courseId, saved.status);
      });
      for (const id of ids) {
        const items = await db.$count(courseItems, eq(courseItems.courseId, id));
        expect([saves.get(id), items]).toEqual(items === 1 ? ['saved', 1] : ['not_found', 0]);
      }
    });

    describe('that is deleted already', () => {
      const deletedLongAgo = async () => {
        const ids = await newCourses();
        const deletedAt = sql`now() - interval '40 days'`;
        await db.update(courses).set({ deletedAt }).where(inArray(courses.id, ids));
        return ids;
      };
      const deletionsOf = async (ids: string[]) => {
        const at = timeText(sql`${courses.deletedAt}`);
        const rows = db.select({ id: courses.id, at }).from(courses);
        return new Map((await rows.where(inArray(courses.id, ids))).map(({ id, at }) => [id, at]));
      };
      const deleteNow = (id: string, seen: Map<string, string>) =>
        deleteCourseForGood(db, actor, id, seen.get(id) ?? '');
      const thrown: unknown[] = [];
      const cleanUp = () => deleteOldCourses(db, (_course, error) => thrown.push(error));
      const goneForGood = (ids: string[]) =>
        db.$count(
          auditEvents,
          and(
            inArray(auditEvents.targetId, ids),
            eq(auditEvents.action, 'course.deleted_for_good'),
          ),
        );

      it('goes once with two servers at the clean-up, and each has a part', async () => {
        const ids = await deletedLongAgo();
        const [one, other] = await Promise.all([cleanUp(), cleanUp()]);
        expect(one + other).toBe(ROUNDS);
        expect(thrown).toEqual([]);
        expect(await goneForGood(ids)).toBe(ROUNDS);
        expect(await db.$count(courses, inArray(courses.id, ids))).toBe(0);
      });

      it('is restored whole or gone, beside a clean-up and someone who deletes it now', async () => {
        const ids = await deletedLongAgo();
        const seen = await deletionsOf(ids);
        const restoring = ids.map((id) => restoreCourse(db, actor, id));
        const now = ids.slice(0, ROUNDS / 2).map((id) => deleteNow(id, seen));
        await Promise.all([...now, cleanUp(), ...restoring]);
        expect(thrown).toEqual([]);
        const restored = (await Promise.all(restoring)).filter(
          ({ status }) => status === 'restored',
        ).length;
        const live = await db.select().from(courses).where(inArray(courses.id, ids));
        expect(live.filter(({ deletedAt }) => deletedAt === null)).toHaveLength(restored);
        expect(await goneForGood(ids)).toBe(ROUNDS - live.length);
      });

      it('goes once when two people confirm at the same moment', async () => {
        const ids = await deletedLongAgo();
        const seen = await deletionsOf(ids);
        const answers = await Promise.all([...ids, ...ids].map((id) => deleteNow(id, seen)));
        expect(answers.filter((one) => one === 'deleted')).toHaveLength(ROUNDS);
        expect(answers.filter((one) => one === 'not_found')).toHaveLength(ROUNDS);
        expect(await goneForGood(ids)).toBe(ROUNDS);
      });

      it('stays when it is deleted again while someone confirms the deletion before', async () => {
        const ids = await deletedLongAgo();
        const seen = await deletionsOf(ids);
        const again = async (id: string) => {
          await restoreCourse(db, actor, id);
          return deleteCourse(db, actor, id);
        };
        const work = ids.map((id) => Promise.all([again(id), deleteNow(id, seen)]));
        const answers = (await Promise.all(work)).map(([, answer]) => answer);
        // Gone means that it was confirmed before anybody restored it.
        const gone = answers.filter((one) => one === 'deleted').length;
        expect(await db.$count(courses, inArray(courses.id, ids))).toBe(ROUNDS - gone);
        expect(await goneForGood(ids)).toBe(gone);
        // Afterwards the old one never fits.
        const left = await deletionsOf(ids);
        const late = await Promise.all([...left.keys()].map((id) => deleteNow(id, seen)));
        expect(new Set(late)).toEqual(new Set(['deleted_again']));
        expect(await goneForGood(ids)).toBe(gone);
      });
    });
  },
);
