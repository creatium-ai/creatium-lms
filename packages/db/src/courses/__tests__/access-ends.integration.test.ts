import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ENDED, OPEN, setEnd } from '../../__tests__/access-end.js';
import { seedInModules } from '../../__tests__/course-item-seeds.js';
import {
  COACH_CONTENT,
  seedEnrolment,
  VIDEO_CONTENT,
  type SeededEnrolment,
} from '../../__tests__/course-seeds.js';
import { LINK_ITEM } from '../../__tests__/module-seeds.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../__tests__/test-db.js';
import { attempts, enrolments } from '../../schema.js';
import { findActiveCourse, pickActiveCourse } from '../active-course.js';
import { launchItem } from '../items/launch.js';
import { findMyOutline } from '../items/outline.js';
import { recordLaunchResult } from '../launch-result.js';
import { launchCourse } from '../launch.js';
import { listMyCourses } from '../lists.js';
import { findMyCourse } from '../my-course.js';
import { readMySummary } from '../my-summary.js';
import { confirmCompletion, reportProgress } from '../progress.js';

let t: OpenTestDb;
let org: string;

beforeAll(async () => {
  t = await openTestDb();
  org = await seedOrganisation(t.db);
});

afterAll(async () => {
  await t.close();
});

const enrolled = (course: object = {}) => seedEnrolment(t.db, org, course);

async function launched(e: SeededEnrolment) {
  const result = await launchCourse(t.db, e);
  if (result.status !== 'launched') {
    throw new Error(result.status);
  }
  const { userId, organisationId } = e;
  return { organisationId, userId, attemptId: result.attempt.id, launchId: result.launchId };
}

/** A way into a course: it readies a person while access is open, and then tries to go on. */
type Door = () => Promise<{ who: SeededEnrolment; tryIt: () => Promise<string> }>;

const DOORS: [string, Door, ok: string][] = [
  [
    'launching a course',
    async () => {
      const who = await enrolled();
      return { who, tryIt: async () => (await launchCourse(t.db, who)).status };
    },
    'launched',
  ],
  [
    'launching a lesson',
    async () => {
      const who = await seedInModules(t.db, org, [LINK_ITEM]);
      const request = { ...who, itemId: who.items[0] };
      return { who, tryIt: async () => (await launchItem(t.db, request)).status };
    },
    'launched',
  ],
  [
    'a progress report of a video that was open',
    async () => {
      const who = await enrolled(VIDEO_CONTENT);
      const owner = await launched(who);
      const report = { ...owner, watchedSeconds: 5, positionSeconds: 5 };
      return { who, tryIt: async () => (await reportProgress(t.db, report)).status };
    },
    'ok',
  ],
  [
    'saying a lesson that was open is done',
    async () => {
      const who = await enrolled({ completionRule: 'on_confirm' });
      const owner = await launched(who);
      return { who, tryIt: async () => (await confirmCompletion(t.db, owner)).status };
    },
    'ok',
  ],
  [
    'the result of a coach session that was open',
    async () => {
      const who = await enrolled(COACH_CONTENT);
      const owner = await launched(who);
      return { who, tryIt: async () => (await recordLaunchResult(t.db, owner)).status };
    },
    'recorded',
  ],
];

describe.each(DOORS)('%s', (_name, door, ok) => {
  it('is refused a minute after the end', async () => {
    const { who, tryIt } = await door();
    await setEnd(t.db, who, ENDED);
    expect(await tryIt()).toBe('access_ended');
  });

  it('works a minute before the end', async () => {
    const { who, tryIt } = await door();
    await setEnd(t.db, who, OPEN);
    expect(await tryIt()).toBe(ok);
  });

  it('works again once the day is moved later, or taken away', async () => {
    for (const later of [OPEN, null]) {
      const { who, tryIt } = await door();
      await setEnd(t.db, who, ENDED);
      await setEnd(t.db, who, later);
      expect(await tryIt()).toBe(ok);
    }
  });
});

describe('after the end', () => {
  it('saves nothing of the lesson that was open, and keeps what was saved', async () => {
    const who = await enrolled({ completionRule: 'on_confirm' });
    const owner = await launched(who);
    await setEnd(t.db, who, ENDED);
    await confirmCompletion(t.db, owner);
    const [kept] = await t.db.select().from(attempts).where(eq(attempts.id, owner.attemptId));
    expect(kept).toMatchObject({ completedAt: null, progress: 0 });
  });

  it('still shows the course, with the day and that it has passed', async () => {
    const who = await enrolled();
    await setEnd(t.db, who, ENDED);
    const found = await findMyCourse(t.db, who);
    expect(found).toMatchObject({ status: 'found', course: { ended: true } });
    const { items } = await listMyCourses(t.db, { ...who, limit: 10 });
    expect(items).toMatchObject([{ ended: true, endsAt: expect.any(Date) }]);
  });

  it('says the day alone before the end, and nothing without one', async () => {
    const who = await enrolled();
    const course = async () => {
      const found = await findMyCourse(t.db, who);
      return found.status === 'found' ? found.course : undefined;
    };
    expect(await course()).not.toHaveProperty('endsAt');
    await setEnd(t.db, who, OPEN);
    expect(await course()).toHaveProperty('endsAt');
    expect(await course()).not.toHaveProperty('ended');
  });

  it('offers the course neither as the active one nor as one to carry on with', async () => {
    const who = await enrolled();
    await launched(who);
    expect(await pickActiveCourse(t.db, who)).toBe(true);
    await setEnd(t.db, who, ENDED);
    expect(await findActiveCourse(t.db, who)).toBeNull();
    expect(await pickActiveCourse(t.db, who)).toBe(false);
    const asked = { ...who, asOf: new Date(), months: 1, recent: 5, dueSoonDays: 7 };
    expect(await readMySummary(t.db, asked)).toMatchObject({ courses: { total: 1 }, recent: [] });
  });
});

/** Whether each answer about the person's own course says that it can be opened. */
async function available(who: SeededEnrolment) {
  const found = await findMyCourse(t.db, who);
  const outline = await findMyOutline(t.db, who);
  const { items } = await listMyCourses(t.db, { ...who, limit: 10 });
  return [
    items[0].available,
    found.status === 'found' && found.course.available,
    outline.status === 'found' && outline.outline.course.available,
  ];
}

const completed = async (who: SeededEnrolment) => {
  await t.db.update(enrolments).set({ completedAt: new Date() }).where(eq(enrolments.id, who.id));
  return who;
};

describe.each([
  ['a course of one piece', () => enrolled()],
  ['a course made of modules', () => seedInModules(t.db, org, [LINK_ITEM])],
  ['a completed course', async () => completed(await enrolled())],
])('whether %s can be opened', (_course, seed: () => Promise<SeededEnrolment>) => {
  it('is yes a minute before the end, in the list, the course and the outline', async () => {
    const who = await seed();
    await setEnd(t.db, who, OPEN);
    expect(await available(who)).toEqual([true, true, true]);
  });

  it('is no a minute after it, and the course stays listed', async () => {
    const who = await seed();
    await setEnd(t.db, who, ENDED);
    expect(await available(who)).toEqual([false, false, false]);
  });
});
