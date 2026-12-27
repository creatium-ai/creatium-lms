import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import type pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { seedCourse, unnamed } from '../../__tests__/course-seeds.js';
import { openRealPostgres, type RealPostgres } from '../../__tests__/real-postgres.js';
import { seedOrganisation, seedPerson } from '../../__tests__/test-db.js';
import { type AuditActor } from '../../audit.js';
import * as schema from '../../schema.js';
import { type Database } from '../../sign-in.js';
import { startVideoUpload } from '../../videos/uploads.js';
import { setPublished, updateCourse } from '../authoring.js';
import { copyCourse } from '../copy/index.js';
import { saveCoursePicture } from '../cover.js';
import { deleteCourse } from '../delete.js';
import { enrol } from '../enrolments.js';
import { saveCourseModules } from '../modules/index.js';
import { placePackage } from '../modules/packages.js';
import { restoreCourse } from '../restore.js';

// The in-process database has one connection. These need TEST_POSTGRES_URL, as CI sets it.
const url = process.env.TEST_POSTGRES_URL;
const LIMITS = { maxBytes: 100, partSize: 100, openPerCourse: 3, openPerOrganisation: 9 };
const HOLDS_THE_COURSE = /from "courses".* for (no key update|update|share)/s;
const TURNS_THE_COURSE = /update "courses" set "published"/;
const ENROLS = /insert into enrolments/;

/** The same database, where `change` is final as soon as someone looked for the course. */
function changedAfter(look: RegExp, pool: pg.Pool, change: () => Promise<unknown>): Database {
  let isDone = false;
  const seen =
    (on: Pick<pg.ClientBase, 'query'>) =>
    async (...args: Parameters<typeof on.query>) => {
      const result: unknown = await on.query(...args);
      const query = args[0] as unknown as string | { text: string };
      if (!isDone && look.test(typeof query === 'string' ? query : query.text)) {
        isDone = true;
        await change();
      }
      return result;
    };
  const connect = async () => {
    const client = await pool.connect();
    return { query: seen(client), release: () => client.release() };
  };
  const own: Partial<Record<string | symbol, unknown>> = { connect, query: seen(pool) };
  const held = new Proxy(pool, {
    get: (target, key) => own[key] ?? (Reflect.get(target, key) as unknown),
  });
  return drizzle(held, { schema }) as unknown as Database;
}

type Work = (db: Database, actor: AuditActor, courseId: string) => unknown;
const statusOf = async (answer: Promise<{ status: string }>) => (await answer).status;

/** Whoever takes the course to change or to read it, and what they are told without one. */
const WORK: [string, Work, unknown][] = [
  [
    'a change of the course',
    (db, actor, id) => statusOf(updateCourse(db, actor, id, { title: 'New' })),
    'not_found',
  ],
  [
    'a new picture',
    (db, actor, id) =>
      saveCoursePicture(db, actor, id, { contentType: 'image/png', bytes: Buffer.from('x') }),
    undefined,
  ],
  [
    'a save of its modules',
    (db, actor, courseId) =>
      statusOf(saveCourseModules(db, actor, { courseId, revision: 0, modules: [] })),
    'not_found',
  ],
  [
    'an uploaded package',
    (db, actor, courseId) => {
      const { organisationId } = actor;
      const place = { organisationId, courseId, kind: 'scorm', title: 'New', actor } as const;
      return statusOf(db.transaction((tx) => placePackage(tx, place)));
    },
    'not_found',
  ],
  [
    'a video upload',
    (db, actor, courseId) =>
      statusOf(startVideoUpload(db, actor, { courseId, fileName: 'a.mp4', byteSize: 1 }, LIMITS)),
    'not_found',
  ],
  ['a copy', (db, actor, id) => copyCourse(db, actor, id), undefined],
  ['a delete', (db, actor, id) => deleteCourse(db, actor, id), 'not_found'],
];

describe.skipIf(!url)(
  'a deleted course that comes back right after someone looked for it, on real Postgres',
  { timeout: 120_000 },
  () => {
    let real: RealPostgres;
    let db: Database;
    let actor: AuditActor;
    beforeAll(async () => {
      real = await openRealPostgres(url ?? '', 'restored_meanwhile');
      db = real.db as unknown as Database;
    });
    afterAll(() => real.close());
    beforeEach(async () => {
      actor = unnamed(await seedOrganisation(db));
    });

    it.each(WORK)('stays as it came back beside %s', async (_name, work, without) => {
      const { organisationId } = actor;
      const courseId = await seedCourse(db, organisationId, { title: 'Old' });
      expect(await deleteCourse(db, actor, courseId)).toBe('deleted');
      let restored: string | undefined;
      const on = changedAfter(HOLDS_THE_COURSE, real.pool, async () => {
        restored = (await restoreCourse(db, actor, courseId)).status;
      });

      expect(await work(on, actor, courseId)).toEqual(without);
      expect(restored).toBe('restored');
      const { courses } = schema;
      expect(
        await db.select().from(courses).where(eq(courses.organisationId, organisationId)),
      ).toEqual([
        expect.objectContaining({
          title: 'Old',
          kind: 'link',
          deletedAt: null,
          coverVersion: null,
        }),
      ]);
    });

    /** A deleted course, and a database where it is back once `look` was done. */
    async function backAfter(look: RegExp) {
      const courseId = await seedCourse(db, actor.organisationId, { published: false });
      expect(await deleteCourse(db, actor, courseId)).toBe('deleted');
      const on = changedAfter(look, real.pool, () => restoreCourse(db, actor, courseId));
      return { courseId, on };
    }

    it('is published, as nothing is in the way of it', async () => {
      const { courseId, on } = await backAfter(TURNS_THE_COURSE);
      expect(await setPublished(on, actor, courseId, true)).toMatchObject({
        status: 'updated',
        course: { published: true, deletedAt: null },
      });
    });

    it('is what was missing for an enrolment, not the person', async () => {
      const { courseId, on } = await backAfter(ENROLS);
      const { organisationId } = actor;
      const userId = await seedPerson(db, organisationId);
      const target = { organisationId, courseId, userId };
      expect(await enrol(on, target)).toEqual({ status: 'course_not_found' });
      expect(await enrol(db, target)).toMatchObject({ status: 'enrolled', changed: true });
    });
  },
);
