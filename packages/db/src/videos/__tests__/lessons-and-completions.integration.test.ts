import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { type InModules, seedInModules } from '../../__tests__/course-item-seeds.js';
import { ageAttempt, seedCourse, unnamed } from '../../__tests__/course-seeds.js';
import { enrolmentOf, seedRule, standing } from '../../__tests__/enrolment-rules.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../__tests__/test-db.js';
import { fileItem, PART, READY, seedVideo } from '../../__tests__/video-seeds.js';
import { markComplete, takeBackMark } from '../../courses/completion-mark.js';
import { launchItem } from '../../courses/items/launch.js';
import { reportProgress } from '../../courses/progress.js';
import { giveCoursesAfter } from '../../enrolment-rules/index.js';
import { attempts } from '../../schema.js';
import { attachVideo } from '../attach.js';
import { claimCompletion, startVideoUpload } from '../uploads.js';

const PROBED = { contentType: 'video/mp4', codecs: 'avc1.64001f', durationSeconds: 300 } as const;
const LIMITS = { maxBytes: 100, partSize: PART, openPerCourse: 50, openPerOrganisation: 500 };

const STEP = 80;

let t: OpenTestDb;
let org: string;
let who: InModules;

beforeAll(async () => {
  t = await openTestDb();
  org = await seedOrganisation(t.db);
});
beforeEach(async () => {
  const { id } = await seedVideo(t.db, org, null, READY);
  who = await seedInModules(t.db, org, [fileItem(id)]);
});
afterAll(() => t.close());

/** Opens the course's only lesson and plays its uploaded video for about this long. */
async function watch(seconds: number) {
  const launched = await launchItem(t.db, { ...who, itemId: who.items[0] });
  if (launched.status !== 'launched') {
    throw new Error(launched.status);
  }
  const { attempt, launchId } = launched;
  const report = { ...who, attemptId: attempt.id, launchId };
  // One report adds a minute and a half at most.
  for (let at = STEP; at <= seconds; at += STEP) {
    await ageAttempt(t.db, attempt.id, STEP + 5);
    const watchedSeconds = attempt.timeSpentSeconds + at;
    await reportProgress(t.db, { ...report, watchedSeconds, positionSeconds: at });
  }
  return attempt.id;
}

async function replaceFile() {
  const { courseId, items } = who;
  const upload = { courseId, target: { itemId: items[0] }, fileName: 'new.mp4', byteSize: 10 };
  const started = await startVideoUpload(t.db, unnamed(org), upload, LIMITS);
  if (started.status !== 'started') {
    throw new Error(started.status);
  }
  await claimCompletion(t.db, org, started.video.id);
  const attached = await attachVideo(t.db, unnamed(org), started.video.id, PROBED);
  expect(attached.status).toBe('attached');
}
const enrolment = () => enrolmentOf(t.db, who.userId, who.courseId);

describe('a course whose last lesson is an uploaded video', () => {
  it('gives the course that comes after it once that is watched', async () => {
    const next = await seedCourse(t.db, org);
    await seedRule(t.db, org, next, { kind: 'course', afterCourseId: who.courseId });
    await watch(240);
    expect(await giveCoursesAfter(t.db, who)).toEqual({ status: 'applied', given: 0 });
    await watch(400);
    expect((await enrolment()).completedAt).toBeInstanceOf(Date);
    expect(await giveCoursesAfter(t.db, who)).toEqual({ status: 'applied', given: 1 });
    expect(await standing(t.db, next)).toEqual([who.userId]);
  });

  it('stays marked by hand when the file is replaced, and is completed by watching the new one', async () => {
    await watch(100);
    const mark = { day: '2026-01-02', reason: 'Seen in class' };
    expect(await markComplete(t.db, unnamed(org), { ...who, ...mark })).toMatchObject({
      status: 'marked',
    });
    const marked = await enrolment();
    await replaceFile();
    expect(await enrolment()).toEqual(marked);

    const attemptId = await watch(320);
    const [attempt] = await t.db.select().from(attempts).where(eq(attempts.id, attemptId));
    expect(attempt.completedAt).toBeInstanceOf(Date);
    expect(await enrolment()).toEqual(marked);
    expect(await takeBackMark(t.db, unnamed(org), who)).toMatchObject({ status: 'taken_back' });
    expect(await enrolment()).toMatchObject({
      completedAt: expect.any(Date),
      completedReason: null,
    });
  });
});
