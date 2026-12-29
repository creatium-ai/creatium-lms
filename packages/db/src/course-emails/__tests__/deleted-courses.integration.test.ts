import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { seedCourse, stored, unnamed } from '../../__tests__/course-seeds.js';
import { openTestDb, type OpenTestDb } from '../../__tests__/test-db.js';
import { setPublished } from '../../courses/authoring.js';
import { deleteCourse } from '../../courses/delete.js';
import { deleteCourseForGood } from '../../courses/delete-for-good.js';
import { restoreCourse } from '../../courses/restore.js';
import { endOverdueEmails } from '../../mail-queue/index.js';
import * as schema from '../../schema.js';
import { readCourseLetter } from '../letter.js';
import { COURSE_ASSIGNED } from '../settings.js';
import { companyWithEmails, give, next, tenMinutesLater, waitingFor } from './world.js';

// A course that anyone was enrolled in cannot be deleted. So an email about a deleted one waits
// only when an API older than this enrolled someone in it.

const { courses, enrolments, mailQueue } = schema;

let t: OpenTestDb;
let org: string;
let someone: string;
let course: string;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());
beforeEach(async () => {
  await t.db.delete(mailQueue);
  ({ org, someone } = await companyWithEmails(t.db));
  course = await seedCourse(t.db, org, { title: 'Fire safety' });
});

const enrolledByAnOldApi = () =>
  t.db.insert(enrolments).values({ organisationId: org, userId: someone, courseId: course });
const lookAgain = () => endOverdueEmails(t.db, [COURSE_ASSIGNED]);
const nextOne = async () => {
  await lookAgain();
  return next(t.db);
};

it('tells nobody of a deleted course, and does not give the email up', async () => {
  await deleteCourse(t.db, unnamed(org), course);
  await enrolledByAnOldApi();
  await tenMinutesLater(t.db, org);
  expect(await nextOne()).toBeUndefined();
  expect(await waitingFor(t.db, someone)).toHaveLength(1);
});

it('tells of it once it is restored and published again, as it is then', async () => {
  await deleteCourse(t.db, unnamed(org), course);
  await enrolledByAnOldApi();
  await tenMinutesLater(t.db, org);
  await lookAgain();

  await restoreCourse(t.db, unnamed(org), course);
  expect(await nextOne()).toBeUndefined();

  await t.db.update(courses).set({ title: 'Fire drill' }).where(eq(courses.id, course));
  await setPublished(t.db, unnamed(org), course, true);
  const email = await nextOne();
  const letter = await readCourseLetter(t.db, email!);
  expect(letter?.courses).toMatchObject([{ id: course, title: 'Fire drill' }]);
});

it('leaves out one that is deleted after its email was taken', async () => {
  await give(t.db, org, someone, course);
  const stays = await give(t.db, org, someone);
  await tenMinutesLater(t.db, org);
  const email = await nextOne();
  const deleted = { published: false, deletedAt: sql`now()` };
  await t.db.update(courses).set(deleted).where(eq(courses.id, course));

  const letter = await readCourseLetter(t.db, email!);
  expect(letter?.courses.map(({ id }) => id)).toEqual([stays]);
  expect(await nextOne()).toBeUndefined();
});

it('has nothing left to send once the course is gone for good', async () => {
  await deleteCourse(t.db, unnamed(org), course);
  await enrolledByAnOldApi();
  await t.db.delete(enrolments).where(eq(enrolments.courseId, course));
  expect(await waitingFor(t.db, someone)).toHaveLength(1);
  const deletion = await stored.deletion(t.db, course);
  expect(await deleteCourseForGood(t.db, unnamed(org), course, deletion)).toBe('deleted');
  expect(await waitingFor(t.db, someone)).toEqual([]);
});
