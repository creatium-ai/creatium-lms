import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedInModules } from '../../__tests__/course-item-seeds.js';
import { ageAttempt } from '../../__tests__/course-seeds.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../__tests__/test-db.js';
import {
  fileItem,
  READY,
  seedCourseFile,
  seedFileEnrolment,
  seedVideo,
} from '../../__tests__/video-seeds.js';
import * as schema from '../../schema.js';
import { grantPlayback } from '../../videos/playback.js';
import { launchItem } from '../items/launch.js';
import { reportProgress } from '../progress.js';

const { courseItems, courses } = schema;

let t: OpenTestDb;
let org: string;

beforeAll(async () => {
  t = await openTestDb();
  org = await seedOrganisation(t.db);
});
afterAll(() => t.close());

/** Someone at a video of ten minutes, and what puts one of 30 seconds in its place. */
const PLACES = {
  'a course': async () => {
    const who = await seedFileEnrolment(t.db, org);
    const replace = async () => {
      const { id } = await seedCourseFile(t.db, org, who.courseId);
      await t.db.update(courses).set({ durationSeconds: 30 }).where(eq(courses.id, who.courseId));
      return id;
    };
    return { who, itemId: who.courseId, videoId: who.videoId, replace };
  },
  'an item': async () => {
    const { id: videoId } = await seedVideo(t.db, org, null, READY);
    const who = await seedInModules(t.db, org, [fileItem(videoId)]);
    const [itemId] = who.items;
    const replace = async () => {
      const { id } = await seedVideo(t.db, org, null, READY);
      await t.db
        .update(courseItems)
        .set({ videoId: id, durationSeconds: 30 })
        .where(eq(courseItems.id, itemId));
      return id;
    };
    return { who, itemId, videoId, replace };
  },
};

describe.each(Object.entries(PLACES))('a late report of the file %s had before', (_, place) => {
  async function replaced() {
    const { who, itemId, videoId, replace } = await place();
    const open = async () => {
      const launched = await launchItem(t.db, { ...who, itemId });
      if (launched.status !== 'launched') {
        throw new Error(launched.status);
      }
      const { launchId, attempt } = launched;
      return { organisationId: org, userId: who.userId, attemptId: attempt.id, launchId };
    };
    let at = await open();
    const report = async (watchedSeconds: number, of?: string) => {
      await ageAttempt(t.db, at.attemptId, 90);
      return reportProgress(t.db, { ...at, watchedSeconds, positionSeconds: 20, videoId: of });
    };
    await report(80, videoId);
    const next = await replace();
    expect((await grantPlayback(t.db, at)).status).toBe('granted');
    const reopen = async () => void (at = await open());
    return { report, old: videoId, next, reopen };
  }

  it('changes nothing, and is answered with the attempt as it is', async () => {
    const { report, old, next } = await replaced();
    const late = await report(160, old);
    expect(late).toMatchObject({
      status: 'ok',
      attempt: { completedAt: null, timeSpentSeconds: 80, positionSeconds: 0 },
    });
    // The new file counts from here on, also with its id in capitals.
    const done = await report(110, next.toUpperCase());
    expect(done.status === 'ok' && done.attempt.completedAt).toBeInstanceOf(Date);
  });

  it('is told apart from one of the new file also when it does not say which file it is of', async () => {
    const { report, next, reopen } = await replaced();
    // Enough to finish the new file, were it of that.
    const late = await report(110);
    expect(late).toMatchObject({
      status: 'ok',
      attempt: { completedAt: null, timeSpentSeconds: 80, positionSeconds: 0 },
    });
    expect(await report(90, next)).toMatchObject({ attempt: { timeSpentSeconds: 90 } });

    // A page from before this counts again once it is opened again.
    await reopen();
    const done = await report(120);
    expect(done.status === 'ok' && done.attempt.completedAt).toBeInstanceOf(Date);
  });
});
