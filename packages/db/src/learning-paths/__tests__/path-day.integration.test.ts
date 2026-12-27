import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { seedCourse } from '../../__tests__/course-seeds.js';
import { withStatus } from '../../__tests__/enrolment-rules.js';
import {
  completeCourse,
  dbNow,
  dropAssignment,
  hoursFrom,
  letDuePass,
  seedAssignment,
  seedPath,
} from '../../__tests__/learning-paths.js';
import {
  openTestDb,
  seedOrganisation,
  seedPerson,
  type OpenTestDb,
} from '../../__tests__/test-db.js';
import { enrolByHand, findMyCourse, listMyCourses } from '../../courses/index.js';

const DAY = 24;

let t: OpenTestDb;
let org: string;
let first: string;
let second: string;
let someone: string;
let now: Date;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(async () => {
  await t.close();
});
beforeEach(async () => {
  org = await seedOrganisation(t.db);
  first = await seedCourse(t.db, org);
  second = await seedCourse(t.db, org);
  someone = await seedPerson(t.db, org, withStatus('active'));
  now = await dbNow(t.db);
});

const inDays = (days: number): Date => hoursFrom(now, days * DAY);
/** A path with these courses, given to this person alone. Answers with the assignment. */
async function give(courseIds: string[], dueAt: Date | null, userId = someone): Promise<string> {
  const path = await seedPath(t.db, org, courseIds);
  return seedAssignment(t.db, org, path, { kind: 'person', userId }, { dueAt });
}
async function read(courseId = first, userId = someone) {
  const result = await findMyCourse(t.db, { organisationId: org, userId, courseId });
  if (result.status !== 'found') {
    throw new Error(`the read was refused: ${result.status}`);
  }
  return result.course;
}
const dayOf = async (...of: Parameters<typeof read>) => (await read(...of)).pathDueAt;

describe('the day learning paths ask a course for', () => {
  it('is the soonest of the paths that hold it, beside the course’s own', async () => {
    await give([first, second], inDays(9));
    await give([second, first], inDays(5));
    await give([second], inDays(2));
    await enrolByHand(
      t.db,
      { organisationId: org, userId: someone },
      { courseId: first, userId: someone, dueAt: inDays(7) },
    );
    expect(await read()).toMatchObject({ pathDueAt: inDays(5), dueAt: inDays(7) });
  });

  it('is left out when no path asks for one', async () => {
    await give([first], null);
    expect(await read()).not.toHaveProperty('pathDueAt');
  });

  it('is that of the person’s own paths', async () => {
    const other = await seedPerson(t.db, org, withStatus('active'));
    await give([first], null);
    await give([first], inDays(3), other);
    expect(await dayOf()).toBeUndefined();
    expect(await dayOf(first, other)).toEqual(inDays(3));
  });

  it('goes when the path is no longer theirs', async () => {
    await give([first], inDays(9));
    const sooner = await give([first], inDays(3));
    await dropAssignment(t.db, sooner);
    expect(await dayOf()).toEqual(inDays(9));
  });

  it('is there once it has passed, while the course is to do', async () => {
    await letDuePass(t.db, await give([first], inDays(3)), inDays(-1));
    expect(await dayOf()).toEqual(inDays(-1));
  });

  it('is not asked of a completed course, in a path that is not finished', async () => {
    await letDuePass(t.db, await give([first, second], inDays(3)), inDays(-1));
    await completeCourse(t.db, someone, first);
    expect(await dayOf(first)).toBeUndefined();
    expect(await dayOf(second)).toEqual(inDays(-1));
  });

  it('is not asked by a finished path', async () => {
    await letDuePass(t.db, await give([first, second], inDays(3)), inDays(-1));
    await completeCourse(t.db, someone, first);
    await completeCourse(t.db, someone, second);
    expect(await dayOf(first)).toBeUndefined();
    expect(await dayOf(second)).toBeUndefined();
  });

  it('is not looked up for the list of courses', async () => {
    await give([first], inDays(3));
    const [row] = (await listMyCourses(t.db, { organisationId: org, userId: someone, limit: 5 }))
      .items;
    expect(row?.course.id).toBe(first);
    expect(row).not.toHaveProperty('pathDueAt');
  });
});
