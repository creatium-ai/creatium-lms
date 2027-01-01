import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../__tests__/test-db.js';
import { courseCatalogSettings, enrolments } from '../../schema.js';
import { answerRequests } from '../answer-requests.js';
import { hasCatalog, isOffered, joinByCode, joinListedCourse, myCatalog } from '../catalog-join.js';
import { saveCatalogSetting } from '../catalog-settings.js';
import type { CatalogLearner } from '../catalog.js';
import { readCourseRequests, takeBackRequest } from '../join-requests.js';
import type { JoinRules } from '../join-rules.js';
import { saveJoinRules } from '../join-rules-save.js';
import { policy } from '../../__tests__/people.js';
import {
  holders,
  learner,
  offeredCourse,
  requestIds,
  requestsOf,
  type OfferedCourse,
} from './join-seeds.js';

const CODE = 'ABCD2345';
const ASKS: JoinRules = { askFirst: true, places: null };
const ONE_PLACE: JoinRules = { askFirst: false, places: 1 };
const HIDDEN = { until: null, listed: false };

let t: OpenTestDb;
let org: string;
let course: OfferedCourse;
let person: CatalogLearner;

/** A course that only its code finds, with these rules. */
async function withCode(rules: Partial<JoinRules>) {
  course = await offeredCourse(t.db, org, rules);
  await setting({ enabled: false, joinCode: CODE, joinCodeListed: false });
}
const setting = (values: Partial<typeof courseCatalogSettings.$inferInsert>) =>
  t.db
    .update(courseCatalogSettings)
    .set(values)
    .where(eq(courseCatalogSettings.courseId, course.courseId));
const join = async (who = person) => (await joinByCode(t.db, who, { code: CODE }))?.status;
const offer = async () =>
  (await myCatalog(t.db, person, { limit: 10, codes: true })).items.map(
    ({ join: way, needsCode }) => way ?? needsCode,
  );
const save = (edit: Omit<Parameters<typeof saveCatalogSetting>[2], 'courseId'>) =>
  saveCatalogSetting(t.db, course.admin, { courseId: course.courseId, ...edit });

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(async () => {
  await t.close();
});
beforeEach(async () => {
  org = await seedOrganisation(t.db);
  person = await learner(t.db, org);
});

describe('a code for a course that asks first', () => {
  beforeEach(() => withCode(ASKS));

  it('makes a request, which gives nothing until somebody says yes', async () => {
    expect([await join(), await join()]).toEqual(['requested', 'requested']);
    expect(await holders(t.db, course)).toEqual([]);
    expect(await readCourseRequests(t.db, course)).toMatchObject({
      offered: true,
      requests: { total: 1 },
    });
    const ids = await requestIds(t.db, course);
    const answer = { courseId: course.courseId, ids, from: 'requests', approve: true } as const;
    await answerRequests(t.db, course.admin, policy('people'), answer);
    expect(await holders(t.db, course)).toEqual([person.id]);
    expect(await join()).toBe('already_enrolled');
  });

  it('shows who asked that they did, and needs the code again once they take it back', async () => {
    expect(await offer()).toEqual([]);
    await join();
    expect(await offer()).toEqual(['requested']);
    expect(await isOffered(t.db, person, course.courseId)).toBe(true);
    expect(await takeBackRequest(t.db, person, course.courseId)).toMatchObject({ needsCode: true });
    expect(await offer()).toEqual([]);
    expect(await joinListedCourse(t.db, person, course.courseId)).toBe('unavailable');
  });

  it('keeps a request after the last day of the code, and takes no new one', async () => {
    await join();
    await setting({ joinCodeUntil: new Date(Date.now() - 1000) });
    expect(await join(await learner(t.db, org))).toBeUndefined();
    expect(await requestsOf(t.db, course)).toHaveLength(1);
    expect(await offer()).toEqual(['requested']);
    expect(await hasCatalog(t.db, person)).toBe(true);
  });

  it('lets who asked join without the code once nobody has to ask', async () => {
    await join();
    await saveJoinRules(t.db, course.admin, {
      courseId: course.courseId,
      askFirst: false,
      places: null,
      was: ASKS,
    });
    expect(await joinListedCourse(t.db, person, course.courseId)).toBe('joined');
    const stranger = await learner(t.db, org);
    expect(await joinListedCourse(t.db, stranger, course.courseId)).toBe('unavailable');
  });
});

describe('a code for a full course', () => {
  beforeEach(() => withCode(ONE_PLACE));

  it('puts the next one on the waitlist, who gets the place once it is free', async () => {
    const first = await learner(t.db, org);
    expect([await join(first), await join()]).toEqual(['joined', 'waitlisted']);
    expect(await holders(t.db, course)).toEqual([first.id]);
    await t.db
      .update(enrolments)
      .set({ removedAt: new Date() })
      .where(eq(enrolments.userId, first.id));
    expect(await join(await learner(t.db, org))).toBe('waitlisted');
    expect(await holders(t.db, course)).toEqual([person.id]);
  });
});

describe('changing who can enroll', () => {
  beforeEach(async () => {
    await withCode(ASKS);
    await join();
  });
  const requests = async () => (await requestsOf(t.db, course)).length;

  it('ends the code and keeps the requests when anyone can', async () => {
    await save({ enabled: true, was: false, codeWas: HIDDEN });
    expect(await join(await learner(t.db, org))).toBeUndefined();
    expect(await requests()).toBe(1);
    await save({ enabled: false, was: true, code: HIDDEN });
    expect(await requests()).toBe(1);
    expect(await join(await learner(t.db, org))).toBeUndefined();
  });

  it('ends the code and the requests when it is turned off', async () => {
    await save({ enabled: false, was: false, codeWas: HIDDEN });
    expect(await join(await learner(t.db, org))).toBeUndefined();
    expect(await requests()).toBe(0);
    expect(await readCourseRequests(t.db, course)).toMatchObject({ offered: false });
  });
});
