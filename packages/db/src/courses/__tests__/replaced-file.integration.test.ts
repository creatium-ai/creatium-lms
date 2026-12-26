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
/** A player, which says which file it shows once it was given another one. */
type Player = PlaybackRequest & { videoId?: string };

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
async function report(at: Player, watchedSeconds: number, seen?: Part[]) {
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

/** Played up to 480 s: not finished, in a file of 600 s. */
async function playMost(at: PlaybackRequest, parts: (...given: Part[]) => Part[] | undefined) {
  for (let watched = 80; watched <= 480; watched += 80) {
    await report(at, watched, parts([0, watched]));
  }
}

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

  it.each([
    ['opened again', open],
    [
      'open while it was replaced',
      async (_who: SeededEnrolment, at: PlaybackRequest): Promise<Player> => {
        const next = await grantPlayback(t.db, at);
        return next.status === 'granted' ? { ...at, videoId: next.videoId } : at;
      },
    ],
  ])('counts a new file from its start, %s', async (_how, goOn) => {
    const who = await seedFileEnrolment(t.db, org);
    const first = await open(who);
    await playMost(first, parts);
    await replaceFile(who);
    const now = await goOn(who, first);
    expect((await grantPlayback(t.db, now)).status).toBe('granted');

    // Played from 560 s backwards, which the old file never showed.
    const early = await report(now, 560, parts([480, 560]));
    expect(early).toMatchObject({ completedAt: null, progress: 0.8, timeSpentSeconds: 560 });
    for (let watched = 640; watched <= 960; watched += 80) {
      await report(now, watched, parts([1040 - watched, 560]));
    }
    expect(await isFinished(who)).toBe(false);
    await report(now, 1020, parts([20, 560]));
    expect(await isFinished(who)).toBe(true);
  });

  it('counts each file for itself when it is replaced twice', async () => {
    const who = await seedFileEnrolment(t.db, org);
    for (const spent of [0, 480]) {
      const at = await open(who);
      for (let watched = 80; watched <= 480; watched += 80) {
        await report(at, spent + watched, parts([0, watched]));
      }
      await replaceFile(who);
    }
    expect((await report(await open(who), 1040, parts([480, 560]))).completedAt).toBeNull();
  });
});

describe('after its file was replaced', () => {
  it('time spent on the old one is no credit for parts said to be seen of the new one', async () => {
    const who = await seedFileEnrolment(t.db, org);
    await playMost(await open(who), (...parts) => parts);
    await replaceFile(who);
    // Played at double speed, or not played at all.
    const attempt = await report(await open(who), 500, [[0, 600]]);
    expect(attempt).toMatchObject({ completedAt: null, progress: 0.8 });
  });

  it('a finished course stays finished', async () => {
    const who = await seedFileEnrolment(t.db, org);
    const at = await open(who);
    await playMost(at, (...parts) => parts);
    const { completedAt } = await report(at, 550, [[480, 550]]);
    await replaceFile(who);
    const launched = await launchCourse(t.db, who);
    expect(launched).toMatchObject({ attempt: { completedAt, timeSpentSeconds: 550 } });
  });

  it('an address in its place counts from its start too', async () => {
    const who = await seedFileEnrolment(t.db, org);
    await playMost(await open(who), (...parts) => parts);
    const content = { videoId: null, contentUrl: 'https://example.test/other.mp4' };
    await t.db.update(schema.courses).set(content).where(eq(schema.courses.id, who.courseId));
    expect((await report(await open(who), 560, [[480, 560]])).completedAt).toBeNull();
  });
});
