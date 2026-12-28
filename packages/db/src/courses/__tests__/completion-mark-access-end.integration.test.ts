import { afterAll, beforeAll, expect, it } from 'vitest';
import { ENDED, OPEN, setEnd } from '../../__tests__/access-end.js';
import { seedInModules } from '../../__tests__/course-item-seeds.js';
import {
  openTestDb,
  seedOrganisation,
  seedPerson,
  type OpenTestDb,
} from '../../__tests__/test-db.js';
import { markComplete, takeBackMark } from '../completion-mark.js';
import { findMyCourse } from '../my-course.js';
import { readMySummary } from '../my-summary.js';

// A mark by hand, and access that ends on a day: neither stands in the way of the other.
let t: OpenTestDb;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());

const MARK = { day: '2026-12-01', reason: 'Attended the class on site' };

async function world(minutes: number) {
  const organisationId = await seedOrganisation(t.db);
  const admin = { id: await seedPerson(t.db, organisationId), organisationId, requestId: null };
  const { courseId, userId } = await seedInModules(t.db, organisationId, [{}, {}]);
  const who = { courseId, userId, organisationId };
  await setEnd(t.db, who, minutes);
  const totals = () =>
    readMySummary(t.db, { ...who, asOf: new Date(), months: 6, recent: 4, dueSoonDays: 7 });
  return { admin, who, totals };
}

it.each([
  ['is over', ENDED, { available: false, ended: true }],
  ['still goes on', OPEN, { available: true }],
])('marks somebody whose access %s, and takes it back', async (_what, minutes, access) => {
  const { admin, who, totals } = await world(minutes);
  expect(await markComplete(t.db, admin, { ...who, ...MARK })).toMatchObject({ status: 'marked' });
  expect(await findMyCourse(t.db, who)).toMatchObject({
    course: {
      state: 'completed',
      completedByHand: true,
      completedDay: MARK.day,
      endsAt: expect.any(Date) as Date,
      ...access,
    },
  });
  expect(await totals()).toMatchObject({ courses: { completed: 1 }, reopened: 0, dueSoon: 0 });
  expect(await takeBackMark(t.db, admin, who)).toMatchObject({
    status: 'taken_back',
    enrolment: { completedAt: null, endsAt: expect.any(Date) as Date },
  });
  expect(await totals()).toMatchObject({ courses: { completed: 0 } });
});
