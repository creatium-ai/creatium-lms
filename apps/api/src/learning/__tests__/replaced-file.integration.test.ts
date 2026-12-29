import { type AttemptProgress, LaunchResponse } from '@open-lms/contracts';
import { ageAttempt, seedCourseFile, seedFileEnrolment } from '@open-lms/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { openWorld, type Actor, type World } from '../../__tests__/world.js';
import { memoryMediaStore } from '../../storage/memory-multipart.js';

const MOVED = 'attempt moved to another video';

let w: World;
let learner: Actor;
let courseId: string;

beforeAll(async () => {
  w = await openWorld({ media: memoryMediaStore() });
});

afterAll(() => w.close());

interface Player {
  attemptId: string;
  launchId: string;
  /** The file it shows, said once it was given an address for it. */
  videoId?: string;
}

async function launch(): Promise<Player> {
  const res = await learner.call('post', `/me/courses/${courseId}/launch`);
  const { attempt, launchId } = LaunchResponse.parse(res.body);
  return { attemptId: attempt.attemptId, launchId };
}

async function report(
  { attemptId, launchId, videoId }: Player,
  watchedSeconds: number,
  ...seen: [number, number][]
): Promise<AttemptProgress> {
  await ageAttempt(w.db, attemptId, 90);
  const body = { launchId, watchedSeconds, positionSeconds: 1, seen, videoId };
  const res = await learner.call('post', `/me/attempts/${attemptId}/progress`, body);
  expect(res.status).toBe(200);
  return res.body as AttemptProgress;
}

async function nextAddress(player: Player): Promise<Player> {
  const { attemptId, launchId } = player;
  const res = await learner.call('post', `/me/attempts/${attemptId}/playback`, { launchId });
  expect(res.status).toBe(200);
  expect(res.body).not.toHaveProperty('events');
  return { ...player, videoId: (res.body as { videoId: string }).videoId };
}

const linesAbout = ({ attemptId }: Player) =>
  w.logLines().filter((line) => line.attemptId === attemptId && line.msg === MOVED);

/** Someone who has played 480 s of a file of 600 s, which is finished at 540 s. */
async function nearTheEnd(): Promise<Player> {
  learner = await w.actor(['learner']);
  const seeded = await seedFileEnrolment(w.db, w.org);
  courseId = seeded.courseId;
  const admin = await w.actor(['admin']);
  await admin.call('put', `/courses/${courseId}/enrolments/${learner.id}`);
  const player = await launch();
  for (let watched = 80; watched <= 480; watched += 80) {
    await report(player, watched, [0, watched]);
  }
  expect(linesAbout(player)).toEqual([]);
  return player;
}

describe('a file that is replaced', () => {
  it.each([
    ['the learner opens the course again', launch],
    ['the open player asks for its next address', nextAddress],
  ])('starts over when %s, and one line says so', async (_when, goOn) => {
    const player = await nearTheEnd();
    await seedCourseFile(w.db, w.org, courseId);
    const now = await nextAddress(await goOn(player));
    expect(await report(now, 560, [480, 560])).toMatchObject({ completedAt: null, progress: 0.8 });
    await launch();

    const lines = linesAbout(now).map(
      ({ time: _t, reqId: _r, service: _s, level: _l, ...own }) => own,
    );
    const ids = { organisationId: w.org, userId: learner.id, courseId, attemptId: now.attemptId };
    expect(lines).toEqual([{ msg: MOVED, ...ids }]);
  });

  it('is finished by its own parts', async () => {
    const old = await nearTheEnd();
    await seedCourseFile(w.db, w.org, courseId);
    const player = await nextAddress(old);
    let last: AttemptProgress | undefined;
    for (let watched = 560; watched <= 1040; watched += 80) {
      last = await report(player, watched, [0, watched - 480]);
    }
    expect(last?.completedAt).not.toBeNull();
  });
});
