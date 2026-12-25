import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedInModules } from '../../__tests__/course-item-seeds.js';
import {
  ageAttempt,
  seedEnrolment,
  stored,
  VIDEO_CONTENT,
  type SeededEnrolment,
} from '../../__tests__/course-seeds.js';
import { VIDEO_ITEM } from '../../__tests__/module-seeds.js';
import { showing } from '../../__tests__/seen-parts.js';
import {
  openTestDb,
  seedOrganisation,
  seedPerson,
  type OpenTestDb,
} from '../../__tests__/test-db.js';
import { seedFileEnrolment } from '../../__tests__/video-seeds.js';
import * as schema from '../../schema.js';
import { launchItem } from '../items/launch.js';
import { launchCourse, type LaunchResult } from '../launch.js';
import { reportProgress } from '../progress.js';
import { type AddSeen } from '../seen.js';

const { attempts, courses } = schema;

let t: OpenTestDb;
let org: string;

beforeAll(async () => {
  t = await openTestDb();
  org = await seedOrganisation(t.db);
});

afterAll(async () => {
  await t.close();
});

interface Sitting extends SeededEnrolment {
  attemptId: string;
  launchId: string;
}

const sat = (enrolment: SeededEnrolment, result: LaunchResult): Sitting => {
  if (result.status !== 'launched') {
    throw new Error(`launch was refused: ${result.status}`);
  }
  return { ...enrolment, attemptId: result.attempt.id, launchId: result.launchId };
};
const open = async (e: SeededEnrolment) => sat(e, await launchCourse(t.db, e));

/** A video of 100 s that is completed at 80 s. */
const video = async () =>
  open(
    await seedEnrolment(t.db, org, {
      ...VIDEO_CONTENT,
      durationSeconds: 100,
      completionPercent: 80,
    }),
  );

const report = ({ id: _enrolment, ...s }: Sitting, watchedSeconds: number, addSeen?: AddSeen) =>
  reportProgress(t.db, { ...s, watchedSeconds, positionSeconds: 0, addSeen });

/** Reports once enough time has gone by for all of it to count. */
async function watch(s: Sitting, watchedSeconds: number, addSeen?: AddSeen) {
  await ageAttempt(t.db, s.attemptId, 90);
  const result = await report(s, watchedSeconds, addSeen);
  if (result.status !== 'ok') {
    throw new Error(`report was refused: ${result.status}`);
  }
  return result.attempt;
}

const stateOf = async (s: Sitting) => {
  const [row] = await t.db.select().from(attempts).where(eq(attempts.id, s.attemptId));
  return row.state;
};

describe('what counts of a video', () => {
  it('is what was seen, not how long it took: the same 20 s four times', async () => {
    const s = await video();
    const attempt = await watch(s, 80, showing([0, 20]));
    expect(attempt).toMatchObject({ progress: 0.2, timeSpentSeconds: 80, completedAt: null });
  });

  it('is the time it took, when more is said to have been seen', async () => {
    const s = await video();
    const attempt = await watch(s, 30, showing([0, 100]));
    expect(attempt).toMatchObject({ progress: 0.3, timeSpentSeconds: 30, completedAt: null });
  });

  it('completes it once enough different parts were seen', async () => {
    const s = await video();
    await watch(s, 50, showing([0, 50]));
    await watch(s, 80, showing([0, 50], [20, 50]));
    const attempt = await watch(s, 110, showing([0, 80]));
    expect(attempt.completedAt).toBeInstanceOf(Date);
    expect((await stored.enrolment(t.db, s.id)).completedAt).toEqual(attempt.completedAt);
  });

  it('is kept from one launch to the next', async () => {
    const s = await video();
    await watch(s, 40, showing([0, 40]));
    const again = await open(s);
    const attempt = await watch(again, 70, showing([60, 90]));
    expect(attempt.progress).toBeCloseTo(0.7);
    expect(await stateOf(again)).toMatchObject({
      seen: [
        [0, 40],
        [60, 90],
      ],
    });
  });

  it('goes for a lesson of a course made of modules too', async () => {
    const who = await seedInModules(t.db, org, [{ ...VIDEO_ITEM, durationSeconds: 100 }]);
    const s = sat(who, await launchItem(t.db, { ...who, itemId: who.items[0] }));
    expect((await watch(s, 80, showing([0, 20]))).progress).toBe(0.2);
    expect((await watch(s, 170, showing([0, 100]))).completedAt).toBeInstanceOf(Date);
    expect((await stored.enrolment(t.db, who.id)).completedAt).toBeInstanceOf(Date);
  });
});

describe('a report without the parts, from a page that was open before', () => {
  it('counts all its play time, as it did', async () => {
    const s = await video();
    expect((await watch(s, 40)).progress).toBe(0.4);
    expect((await watch(s, 80)).completedAt).toBeInstanceOf(Date);
    expect(await stateOf(s)).not.toHaveProperty('seen');
  });
});

describe('an attempt that is open from before', () => {
  it('counts as seen from the start for the time it was played, and goes on from there', async () => {
    const s = await video();
    await watch(s, 40);
    const now = await open(s);
    const same = await watch(now, 60, showing([20, 40]));
    expect(same.progress).toBe(0.4);
    const more = await watch(now, 80, showing([20, 60]));
    expect(more.progress).toBe(0.6);
  });

  it('never loses progress it has', async () => {
    const s = await video();
    await watch(s, 40);
    await t.db.update(courses).set({ durationSeconds: 1000 }).where(eq(courses.id, s.courseId));
    expect((await watch(await open(s), 50, showing([0, 10]))).progress).toBe(0.4);
  });
});

describe('a report that comes', () => {
  it('twice changes nothing the second time', async () => {
    const s = await video();
    const first = await watch(s, 30, showing([0, 30]));
    expect(await report(s, 30, showing([0, 30]))).toEqual({ status: 'ok', attempt: first });
  });

  it('late takes nothing back, and loses no part it tells of', async () => {
    const s = await video();
    await watch(s, 60, showing([0, 40], [70, 90]));
    const late = await watch(s, 30, showing([0, 30]));
    expect(late).toMatchObject({ progress: 0.6, timeSpentSeconds: 60 });
    expect(await stateOf(s)).toMatchObject({
      watchedSeconds: 60,
      seen: [
        [0, 40],
        [70, 90],
      ],
    });
  });

  it('from an earlier launch adds no part', async () => {
    const s = await video();
    await open(s);
    expect(await report(s, 30, showing([0, 30]))).toEqual({ status: 'superseded' });
    expect(await stateOf(s)).not.toHaveProperty('seen');
  });

  it('from someone else is refused as if there were no such attempt', async () => {
    const s = await video();
    const userId = await seedPerson(t.db, org, { status: 'active' });
    expect(await report({ ...s, userId }, 30, showing([0, 30]))).toEqual({ status: 'not_found' });
    expect(await stateOf(s)).not.toHaveProperty('seen');
  });
});

it('the parts of a file go with it when another one takes its place', async () => {
  const enrolment = await seedFileEnrolment(t.db, org);
  const s = await open(enrolment);
  await watch(s, 60, showing([300, 360]));
  await t.db
    .update(attempts)
    .set({ state: { ...(await stateOf(s)), videoId: crypto.randomUUID() } })
    .where(eq(attempts.id, s.attemptId));

  const now = await open(enrolment);
  expect(await stateOf(now)).not.toHaveProperty('seen');
  // What was played of the old file still counts, from the start of the new one.
  await watch(now, 90, showing([60, 90]));
  expect(await stateOf(now)).toMatchObject({ seen: [[0, 90]] });
});
