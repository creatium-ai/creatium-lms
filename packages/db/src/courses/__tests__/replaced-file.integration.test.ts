import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ageAttempt, stored, type SeededEnrolment } from '../../__tests__/course-seeds.js';
import { showing } from '../../__tests__/seen-parts.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../__tests__/test-db.js';
import { seedCourseFile, seedFileEnrolment } from '../../__tests__/video-seeds.js';
import * as schema from '../../schema.js';
import { grantPlayback, type PlaybackRequest } from '../../videos/playback.js';
import { launchCourse } from '../launch.js';
import { reportProgress } from '../progress.js';

type Part = [number, number];

let t: OpenTestDb;
let org: string;

beforeAll(async () => {
  t = await openTestDb();
  org = await seedOrganisation(t.db);
});

afterAll(async () => {
  await t.close();
});

async function open(who: SeededEnrolment): Promise<PlaybackRequest> {
  const { organisationId, userId, courseId } = who;
  const launched = await launchCourse(t.db, { organisationId, userId, courseId });
  if (launched.status !== 'launched') {
    throw new Error(`launch was refused: ${launched.status}`);
  }
  const { attempt, launchId } = launched;
  return { organisationId, userId, attemptId: attempt.id, launchId };
}

/** Another file, as long as it says: the course is finished at 90% of it. */
async function replaceFile({ courseId }: SeededEnrolment, durationSeconds = 600) {
  await seedCourseFile(t.db, org, courseId);
  await t.db.update(schema.courses).set({ durationSeconds }).where(eq(schema.courses.id, courseId));
}

/** One report, once enough time has gone by for all of it to count. */
async function report(at: PlaybackRequest, watchedSeconds: number, seen?: Part[]) {
  await ageAttempt(t.db, at.attemptId, 90);
  const addSeen = seen && showing(...seen);
  const said = { ...at, watchedSeconds, positionSeconds: 1, addSeen };
  const result = await reportProgress(t.db, said);
  if (result.status !== 'ok') {
    throw new Error(`report was refused: ${result.status}`);
  }
  return result.attempt;
}

const isFinished = async ({ id }: SeededEnrolment) =>
  (await stored.enrolment(t.db, id)).completedAt !== null;

// Pages from before the parts of a video were told send none.
describe.each([
  ['with its parts', (...parts: Part[]) => parts],
  ['without parts', () => undefined],
])('a report %s', (_, parts) => {
  it('of the old file finishes nothing in a shorter one, and its time was still spent', async () => {
    const who = await seedFileEnrolment(t.db, org);
    const at = await open(who);
    await report(at, 80, parts([0, 80]));
    await replaceFile(who, 60);
    const attempt = await report(at, 81, parts([0, 81]));
    expect(attempt).toMatchObject({ completedAt: null, timeSpentSeconds: 81 });
    expect(attempt.progress).toBeCloseTo(80 / 600);
    expect(await isFinished(who)).toBe(false);
  });
});
