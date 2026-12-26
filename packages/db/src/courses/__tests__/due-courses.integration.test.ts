import { createHash } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { seedCourse, unnamed } from '../../__tests__/course-seeds.js';
import { ENDED, OPEN, setEnd } from '../../__tests__/access-end.js';
import { withStatus } from '../../__tests__/enrolment-rules.js';
import {
  completeCourse,
  dbNow,
  hoursFrom,
  seedAssignment,
  seedPath,
} from '../../__tests__/learning-paths.js';
import {
  openTestDb,
  seedOrganisation,
  seedPerson,
  type OpenTestDb,
} from '../../__tests__/test-db.js';
import { listDueCourses, saveCalendarLink } from '../../calendar-links.js';
import { courses, enrolments } from '../../schema.js';
import { changeByHand, enrolByHand, removeByHand } from '../enrol-by-hand.js';
import { findMyCourse } from '../my-course.js';

const DAY = 24;

let t: OpenTestDb;
let org: string;
let userId: string;
let now: Date;
let keyHash: string;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());
beforeEach(async () => {
  org = await seedOrganisation(t.db);
  userId = await seedPerson(t.db, org, withStatus('active'));
  now = await dbNow(t.db);
  keyHash = createHash('sha256').update(userId).digest('hex');
  const me = { id: userId, organisationId: org, requestId: null };
  await saveCalendarLink(t.db, me, { keyHash, replaces: null });
});

const inDays = (days: number): Date => hoursFrom(now, days * DAY);
const me = () => ({ organisationId: org, userId });
const listed = () => listDueCourses(t.db, me(), keyHash);
const given = async (title: string, dueAt?: Date): Promise<string> => {
  const courseId = await seedCourse(t.db, org, { title });
  await enrolByHand(t.db, unnamed(org), { courseId, userId, dueAt });
  return courseId;
};
const titles = async () => ((await listed()) ?? []).map(({ title }) => title).toSorted();

it('has the title and day of each course that has one, late ones too', async () => {
  const late = await given('Late');
  await t.db.update(enrolments).set({ dueAt: inDays(-3) });
  const soon = await given('Soon', inDays(5));
  await given('Without a day');
  expect(await listed()).toEqual(
    expect.arrayContaining([
      { id: late, title: 'Late', dueAt: inDays(-3) },
      { id: soon, title: 'Soon', dueAt: inDays(5) },
    ]),
  );
  expect(await titles()).toEqual(['Late', 'Soon']);
});

it('has a new day once the date moves', async () => {
  const id = await given('Moved', inDays(5));
  await changeByHand(t.db, unnamed(org), { courseId: id, userId, dueAt: inDays(9) });
  expect(await listed()).toEqual([{ id, title: 'Moved', dueAt: inDays(9) }]);
});

it('leaves out a course that is finished, removed or not published, as the list does', async () => {
  const [finished, removed, hidden] = [
    await given('Finished', inDays(1)),
    await given('Removed', inDays(1)),
    await given('Not published', inDays(1)),
  ];
  expect(await titles()).toEqual(['Finished', 'Not published', 'Removed']);
  await completeCourse(t.db, userId, finished);
  await removeByHand(t.db, unnamed(org), { courseId: removed, userId });
  await t.db.update(courses).set({ published: false }).where(eq(courses.id, hidden));
  expect(await titles()).toEqual([]);
});

it('leaves out a course once the person’s access to it has ended', async () => {
  const [ended, open] = [await given('Ended', inDays(1)), await given('Still open', inDays(1))];
  await setEnd(t.db, { ...me(), courseId: ended }, ENDED);
  await setEnd(t.db, { ...me(), courseId: open }, OPEN);
  expect(await titles()).toEqual(['Still open']);
});

it('is only about that person', async () => {
  const other = await seedPerson(t.db, org, withStatus('active'));
  const courseId = await seedCourse(t.db, org);
  await enrolByHand(t.db, unnamed(org), { courseId, userId: other, dueAt: inDays(5) });
  expect(await listed()).toEqual([]);
});

it('says the days that the page of the course says, that of a learning path too', async () => {
  const courseId = await given('In a path', inDays(9));
  const path = await seedPath(t.db, org, [courseId]);
  await seedAssignment(t.db, org, path, { kind: 'person', userId }, { dueAt: inDays(4) });
  const page = await findMyCourse(t.db, { ...me(), courseId });
  const { dueAt, pathDueAt } = page.status === 'found' ? page.course : {};
  expect(pathDueAt).toEqual(inDays(4));
  expect(await listed()).toEqual([{ id: courseId, title: 'In a path', dueAt, pathDueAt }]);
});

it('has a course that only a learning path gives a day', async () => {
  const courseId = await seedCourse(t.db, org);
  const path = await seedPath(t.db, org, [courseId]);
  await seedAssignment(t.db, org, path, { kind: 'person', userId }, { dueAt: inDays(4) });
  expect(await listed()).toMatchObject([{ id: courseId, dueAt: null, pathDueAt: inDays(4) }]);
});
