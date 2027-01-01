import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { openRealPostgres, type RealPostgres } from '../../../__tests__/real-postgres.js';
import { type TestDb } from '../../../__tests__/test-db.js';
import { partOf, whileChanging } from '../../../__tests__/while-changing.js';
import { courseGroups, enrolments } from '../../../schema.js';
import { addCourseGroups, changeCourseGroup } from '../change.js';
import { type Classroom, namesIn, seedClassroom, whyNot } from './world.js';

// The in-process database has one connection. These need TEST_POSTGRES_URL, as CI sets it.
const url = process.env.TEST_POSTGRES_URL;

describe.runIf(url)('two changes of the groups of one course at the same moment', () => {
  let real: RealPostgres;
  let db: TestDb;
  let c: Classroom;
  let group: string;

  beforeAll(async () => {
    real = await openRealPostgres(url as string, 'course_group_races');
    db = real.db as unknown as TestDb;
  });
  afterAll(async () => {
    await real.close();
  });
  beforeEach(async () => {
    c = await seedClassroom(db);
    [group] = await addCourseGroups(db, c.actor, c.courseId, [{ name: 'Morning', personIds: [] }]);
  });

  const takeFromCourse = (on: TestDb) =>
    on
      .update(enrolments)
      .set({ removedAt: new Date() })
      .where(and(eq(enrolments.courseId, c.courseId), eq(enrolments.userId, c.people.Ada)));
  const putAda = (on: TestDb) =>
    changeCourseGroup(
      on,
      c.actor,
      { courseId: c.courseId, groupId: group },
      { add: [c.people.Ada, c.people.Bo] },
    );

  it('puts nobody in a group who is being taken out of the course', async () => {
    expect(await whileChanging(real, takeFromCourse, () => whyNot(putAda(db)))).toBe('people_gone');
    expect(await namesIn(db, group)).toEqual([]);
  });

  it('takes out who was put in while they were being taken out of the course', async () => {
    await whileChanging(
      real,
      (other) => putAda(partOf(other)),
      () => takeFromCourse(db).then(() => undefined),
    );
    expect(await namesIn(db, group)).toEqual(['Bo']);
  });

  it('never makes more than 100 groups', async () => {
    const more = (from: number, count: number) =>
      Array.from({ length: count }, (_, at) => ({ name: `G${from + at}`, personIds: [] }));
    await addCourseGroups(db, c.actor, c.courseId, more(0, 98));
    const second = await whileChanging(
      real,
      (other) => addCourseGroups(partOf(other), c.actor, c.courseId, more(98, 1)),
      () => whyNot(addCourseGroups(db, c.actor, c.courseId, more(99, 1))),
    );
    expect(second).toBe('too_many');
    const made = await db.select().from(courseGroups).where(eq(courseGroups.courseId, c.courseId));
    expect(made).toHaveLength(100);
  });

  it('refuses the second of two new names', async () => {
    const rename = (on: TestDb, name: string) =>
      changeCourseGroup(
        on,
        c.actor,
        { courseId: c.courseId, groupId: group },
        { name, was: 'Morning' },
      );
    const second = await whileChanging(
      real,
      (other) => rename(partOf(other), 'Early'),
      () => whyNot(rename(db, 'Late')),
    );
    expect(second).toBe('name_changed');
  });
});
