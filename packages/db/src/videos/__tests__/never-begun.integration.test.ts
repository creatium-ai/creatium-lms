import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { seedCourse } from '../../__tests__/course-seeds.js';
import {
  openTestDb,
  seedOrganisation,
  seedPerson,
  type OpenTestDb,
} from '../../__tests__/test-db.js';
import { PART, seedVideo } from '../../__tests__/video-seeds.js';
import { type AuditActor } from '../../audit.js';
import * as schema from '../../schema.js';
import { setStorageUploadId } from '../begun.js';
import { claimVideoGarbage } from '../sweep.js';
import { endVideoUpload, startVideoUpload } from '../uploads.js';

// The API stopped after it wrote the row of an upload and before storage had answered. Nobody was
// told of that upload, so nobody can finish or cancel it.

const { videos } = schema;
const LIMITS = { maxBytes: PART, partSize: PART, openPerCourse: 2, openPerOrganisation: 100 };
const minutesAgo = (minutes: number) => sql`now() - make_interval(mins => ${minutes})`;

let t: OpenTestDb;
let actor: AuditActor;
let courseId: string;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());
beforeEach(async () => {
  const organisationId = await seedOrganisation(t.db);
  actor = { id: await seedPerson(t.db, organisationId), organisationId, requestId: 'req-v' };
  courseId = await seedCourse(t.db, organisationId, { published: false });
});

const written = (minutes: number, storageUploadId: string | null = null) =>
  seedVideo(t.db, actor.organisationId, courseId, {
    createdAt: minutesAgo(minutes),
    storageUploadId,
  });
const start = async (limits = LIMITS) => {
  const upload = { courseId, fileName: 'a.mp4', byteSize: 1 };
  return (await startVideoUpload(t.db, actor, upload, limits)).status;
};
const rowOf = async (id: string) => (await t.db.select().from(videos).where(eq(videos.id, id)))[0];

it.each([
  ['a course', LIMITS],
  ['the organisation', { ...LIMITS, openPerCourse: 100, openPerOrganisation: 2 }],
])('takes no place of %s after five minutes', async (_of, limits) => {
  await written(6);
  await written(6);
  expect(await start(limits)).toBe('started');
});

it('takes a place while storage may still answer, and once it has', async () => {
  await written(4);
  await written(6, 'up-1');
  expect(await start()).toBe('too_many_uploads');
});

it('is taken by the sweep after five minutes, and not before', async () => {
  const [waiting, begun, never] = [await written(4), await written(6, 'up-1'), await written(6)];
  const claimed = (await claimVideoGarbage(t.db, 1000)).map(({ id }) => id);
  expect([waiting, begun, never].map(({ id }) => claimed.includes(id))).toEqual([
    false,
    false,
    true,
  ]);
});

it('takes the id from storage in time, and says when it came too late', async () => {
  const [inTime, late, cancelled] = [await written(4), await written(6), await written(1)];
  await endVideoUpload(t.db, actor, cancelled.id, { cancelled: true });
  expect(await setStorageUploadId(t.db, inTime.id, 'up-1')).toBe(true);
  expect(await setStorageUploadId(t.db, late.id, 'up-2')).toBe(false);
  expect(await setStorageUploadId(t.db, cancelled.id, 'up-3')).toBe(false);
  const ids = [await rowOf(inTime.id), await rowOf(late.id), await rowOf(cancelled.id)];
  expect(ids.map((row) => row.storageUploadId)).toEqual(['up-1', null, null]);
});
