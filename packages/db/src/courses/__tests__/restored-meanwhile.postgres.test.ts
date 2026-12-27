import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import type pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { seedCourse, unnamed } from '../../__tests__/course-seeds.js';
import { openRealPostgres, type RealPostgres } from '../../__tests__/real-postgres.js';
import { seedOrganisation } from '../../__tests__/test-db.js';
import { type AuditActor } from '../../audit.js';
import * as schema from '../../schema.js';
import { type Database } from '../../sign-in.js';
import { startVideoUpload } from '../../videos/uploads.js';
import { updateCourse } from '../authoring.js';
import { copyCourse } from '../copy/index.js';
import { saveCoursePicture } from '../cover.js';
import { deleteCourse } from '../delete.js';
import { saveCourseModules } from '../modules/index.js';
import { placePackage } from '../modules/packages.js';
import { restoreCourse } from '../restore.js';

// The in-process database has one connection. These need TEST_POSTGRES_URL, as CI sets it.
const url = process.env.TEST_POSTGRES_URL;
const LIMITS = { maxBytes: 100, partSize: 100, openPerCourse: 3, openPerOrganisation: 9 };
const HOLDS_THE_COURSE = /from "courses".* for (no key update|update|share)/s;

/** The same database, where `change` is final as soon as a transaction looked for its course. */
function changedAfterTheLook(pool: pg.Pool, change: () => Promise<unknown>): Database {
  let isDone = false;
  const looked = async (query: unknown) => {
    const text = typeof query === 'string' ? query : (query as { text: string }).text;
    if (!isDone && HOLDS_THE_COURSE.test(text)) {
      isDone = true;
      await change();
    }
  };
  const connect = async () => {
    const client = await pool.connect();
    const query = async (...args: Parameters<typeof client.query>) => {
      const result: unknown = await client.query(...args);
      await looked(args[0]);
      return result;
    };
    return { query, release: () => client.release() };
  };
  const held = new Proxy(pool, {
    get: (target, key) => (key === 'connect' ? connect : (Reflect.get(target, key) as unknown)),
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
      const on = changedAfterTheLook(real.pool, async () => {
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
  },
);
