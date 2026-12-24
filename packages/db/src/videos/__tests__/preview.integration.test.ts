import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { deactivate, seedEnrolment, VIDEO_CONTENT } from '../../__tests__/course-seeds.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../__tests__/test-db.js';
import { seedCourseFile, seedFileEnrolment } from '../../__tests__/video-seeds.js';
import { removeEnrolment } from '../../courses/enrolments.js';
import { launchCourse } from '../../courses/launch.js';
import { findMyCourse } from '../../courses/my-course.js';
import { reportProgress } from '../../courses/progress.js';
import * as schema from '../../schema.js';
import { previewFor } from '../playback.js';

const { attempts, courses, organisations } = schema;

let t: OpenTestDb;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(async () => {
  await t.close();
});

type Enrolment = Awaited<ReturnType<typeof seedEnrolment>>;

const own = async () => seedFileEnrolment(t.db, await seedOrganisation(t.db));

describe('the file a picture is drawn from', () => {
  it('is there for whoever may watch it, before any attempt, and starts none', async () => {
    const enrolment = await own();
    expect(await previewFor(t.db, enrolment)).toMatchObject({
      userId: enrolment.userId,
      contentType: 'video/mp4',
    });
    const isTheirs = eq(attempts.enrolmentId, enrolment.enrolmentId);
    expect(await t.db.select().from(attempts).where(isTheirs)).toEqual([]);
  });

  it.each<[string, (enrolment: Enrolment) => Promise<unknown>]>([
    ['the enrolment is removed', (e) => removeEnrolment(t.db, e)],
    ['the person is deactivated', (e) => deactivate(t.db, e.userId)],
    [
      'the course is unpublished',
      (e) => t.db.update(courses).set({ published: false }).where(eq(courses.id, e.courseId)),
    ],
    [
      'the organisation is closed',
      (e) =>
        t.db
          .update(organisations)
          .set({ closedAt: new Date() })
          .where(eq(organisations.id, e.organisationId)),
    ],
  ])('is gone once %s', async (_what, change) => {
    const enrolment = await own();
    await change(enrolment);
    expect(await previewFor(t.db, enrolment)).toBeUndefined();
  });

  it('is not there for another person, another organisation, or a video at an address', async () => {
    const enrolment = await own();
    const other = await own();
    const { userId, organisationId } = other;
    expect(await previewFor(t.db, { ...enrolment, userId })).toBeUndefined();
    expect(await previewFor(t.db, { ...enrolment, organisationId })).toBeUndefined();
    const org = await seedOrganisation(t.db);
    const elsewhere = await seedEnrolment(t.db, org, VIDEO_CONTENT);
    expect(await previewFor(t.db, elsewhere)).toBeUndefined();
  });
});

describe('where the video would carry on from', () => {
  async function watchedTo(positionSeconds: number) {
    const enrolment = await own();
    const launched = await launchCourse(t.db, enrolment);
    if (launched.status !== 'launched') {
      throw new Error(launched.status);
    }
    await reportProgress(t.db, {
      ...enrolment,
      attemptId: launched.attempt.id,
      launchId: launched.launchId,
      watchedSeconds: positionSeconds,
      positionSeconds,
    });
    return { enrolment, attemptId: launched.attempt.id };
  }
  const videoOf = async (enrolment: Enrolment) => {
    const found = await findMyCourse(t.db, enrolment);
    return found.status === 'found' ? found.course.course.video : found.status;
  };

  it('is the place it was left', async () => {
    const { enrolment } = await watchedTo(200);
    expect(await videoOf(enrolment)).toEqual({ uploaded: true, resumeAtSeconds: 200 });
  });

  it('is the start near the end, once completed, and in another file', async () => {
    const ended = await watchedTo(599);
    expect(await videoOf(ended.enrolment)).toMatchObject({ resumeAtSeconds: 0 });
    const done = await watchedTo(200);
    const isIt = eq(attempts.id, done.attemptId);
    await t.db.update(attempts).set({ completedAt: new Date() }).where(isIt);
    expect(await videoOf(done.enrolment)).toMatchObject({ resumeAtSeconds: 0 });
    const { enrolment } = await watchedTo(200);
    await seedCourseFile(t.db, enrolment.organisationId, enrolment.courseId);
    expect(await videoOf(enrolment)).toMatchObject({ resumeAtSeconds: 0 });
  });
});
