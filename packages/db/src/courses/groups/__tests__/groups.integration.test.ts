import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { seedCourse, unnamed } from '../../../__tests__/course-seeds.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../../__tests__/test-db.js';
import { courseGroups, courses, enrolments, users } from '../../../schema.js';
import { wholeOrganisation } from '../../../unit-scope.js';
import { copyCourse } from '../../copy/index.js';
import { deleteCourse } from '../../delete.js';
import { removeEnrolment } from '../../enrolments.js';
import { findMyCourse } from '../../my-course.js';
import { restoreCourse } from '../../restore.js';
import { addCourseGroups, changeCourseGroup, deleteCourseGroup } from '../change.js';
import { listCourseGroups } from '../read.js';
import { addCourseGroupSet } from '../sets.js';
import { type Classroom, namesIn, recorded, seedClassroom, whyNot } from './world.js';

let t: OpenTestDb;
let c: Classroom;
beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());
beforeEach(async () => {
  c = await seedClassroom(t.db);
});

const ids = (...names: string[]) => names.map((name) => c.people[name]);
const add = (name: string, ...names: string[]) =>
  addCourseGroups(t.db, c.actor, c.courseId, [{ name, personIds: ids(...names) }]);
const place = (groupId: string) => ({ courseId: c.courseId, groupId });
const groupNames = async (courseId = c.courseId) =>
  (await t.db.select().from(courseGroups).where(eq(courseGroups.courseId, courseId))).map(
    ({ name }) => name,
  );

describe('a group of a course', () => {
  it('has the people it was made with, who can be in another too', async () => {
    const [morning] = await add('Morning', 'Ada', 'Bo');
    const [evening] = await add('Evening', 'Bo', 'Cy');
    expect(await namesIn(t.db, morning)).toEqual(['Ada', 'Bo']);
    expect(await namesIn(t.db, evening)).toEqual(['Bo', 'Cy']);
    expect(await recorded(t.db, c.org)).toEqual([
      ['course.group_added', { courseGroup: 'Morning', people: '2' }],
      ['course.group_added', { courseGroup: 'Evening', people: '2' }],
    ]);
  });

  it('gets a name, people and loses people in one change', async () => {
    const [group] = await add('Morning', 'Ada', 'Bo');
    const change = { name: 'Early', was: 'Morning', add: ids('Bo', 'Cy'), remove: ids('Ada') };
    await changeCourseGroup(t.db, c.actor, place(group), change);
    expect(await namesIn(t.db, group)).toEqual(['Bo', 'Cy']);
    expect((await recorded(t.db, c.org))[1]).toEqual([
      'course.group_changed',
      {
        courseGroup: 'Early',
        previousCourseGroup: 'Morning',
        peopleAdded: '1',
        peopleRemoved: '1',
      },
    ]);
  });

  it('is not recorded when nothing changed', async () => {
    const [group] = await add('Morning', 'Ada');
    await changeCourseGroup(t.db, c.actor, place(group), { add: ids('Ada'), remove: ids('Bo') });
    expect(await recorded(t.db, c.org)).toHaveLength(1);
  });

  it('keeps everyone in the course when it is deleted', async () => {
    const [group] = await add('Morning', 'Ada', 'Bo');
    await deleteCourseGroup(t.db, c.actor, place(group), 2);
    expect(await groupNames()).toEqual([]);
    const standing = await t.db
      .select()
      .from(enrolments)
      .where(eq(enrolments.courseId, c.courseId));
    expect(standing.every(({ removedAt }) => removedAt === null)).toBe(true);
  });
});

describe('a change that is refused changes nothing', () => {
  it('when one of the people is not in the course', async () => {
    const other = await seedClassroom(t.db);
    const [group] = await add('Morning', 'Ada');
    const change = { name: 'New', add: [c.people.Bo, other.people.Cy] };
    expect(await whyNot(changeCourseGroup(t.db, c.actor, place(group), change))).toBe(
      'people_gone',
    );
    expect(await groupNames()).toEqual(['Morning']);
    expect(await namesIn(t.db, group)).toEqual(['Ada']);
  });

  it('when the name is taken, in other letters too, but another course may have it', async () => {
    await add('Morning');
    expect(await whyNot(add('MORNING', 'Ada'))).toBe('name_taken');
    const courseId = await seedCourse(t.db, c.org);
    await addCourseGroups(t.db, c.actor, courseId, [{ name: 'Morning', personIds: [] }]);
    expect(await groupNames(courseId)).toEqual(['Morning']);
  });

  it('when it would be one group too many', async () => {
    const many = Array.from({ length: 100 }, (_, at) => ({ name: `G${at}`, personIds: [] }));
    await addCourseGroups(t.db, c.actor, c.courseId, many);
    expect(await whyNot(add('One more'))).toBe('too_many');
  });

  it('when somebody else gave it another name or other people', async () => {
    const [group] = await add('Morning', 'Ada');
    const rename = { name: 'Late', was: 'Noon' };
    expect(await whyNot(changeCourseGroup(t.db, c.actor, place(group), rename))).toBe(
      'name_changed',
    );
    expect(await whyNot(deleteCourseGroup(t.db, c.actor, place(group), 2))).toBe('people_moved');
  });

  it('when the group is of another course, or the course of another company or deleted', async () => {
    const [group] = await add('Morning');
    const courseId = await seedCourse(t.db, c.org);
    const elsewhere = { courseId, groupId: group };
    expect(await whyNot(deleteCourseGroup(t.db, c.actor, elsewhere))).toBe('no_group');
    const stranger = unnamed(await seedOrganisation(t.db));
    expect(await whyNot(deleteCourseGroup(t.db, stranger, place(group)))).toBe('no_course');
    await t.db
      .update(courses)
      .set({ deletedAt: new Date(), published: false })
      .where(eq(courses.id, c.courseId));
    expect(await whyNot(deleteCourseGroup(t.db, c.actor, place(group)))).toBe('no_course');
  });
});

describe('the people of a group', () => {
  it('leave it with the course, and are not back in it when enrolled again', async () => {
    const [group] = await add('Morning', 'Ada', 'Bo');
    await removeEnrolment(t.db, {
      organisationId: c.org,
      courseId: c.courseId,
      userId: c.people.Ada,
    });
    expect(await namesIn(t.db, group)).toEqual(['Bo']);
    await t.db
      .update(enrolments)
      .set({ removedAt: null })
      .where(eq(enrolments.userId, c.people.Ada));
    expect(await namesIn(t.db, group)).toEqual(['Bo']);
  });

  it('leave it when they are erased', async () => {
    const [group] = await add('Morning', 'Ada', 'Bo');
    await t.db.delete(users).where(eq(users.id, c.people.Ada));
    expect(await namesIn(t.db, group)).toEqual(['Bo']);
  });

  it('read the names of their own groups, and no field without one', async () => {
    await add('Morning', 'Ada', 'Bo');
    await add('evening', 'Ada');
    const mine = async (name: string) => {
      const userId = c.people[name];
      const asked = { organisationId: c.org, userId, courseId: c.courseId };
      const found = await findMyCourse(t.db, asked);
      return found.status === 'found' ? found.course.groups : found.status;
    };
    expect(await mine('Ada')).toEqual(['evening', 'Morning']);
    expect(await mine('Dee')).toBeUndefined();
  });
});

it('gives a copy of the course the names of its groups, and nobody and no set', async () => {
  const [morning] = await add('Morning', 'Ada');
  const [evening] = await add('Evening', 'Bo');
  const set = { name: 'Classes', groupIds: [morning, evening] };
  await addCourseGroupSet(t.db, c.actor, c.courseId, set);
  const copy = await copyCourse(t.db, c.actor, c.courseId);
  const courseId = typeof copy === 'object' ? copy.course.id : '';
  const made = await t.db.select().from(courseGroups).where(eq(courseGroups.courseId, courseId));
  expect(made.map(({ name }) => name).sort()).toEqual(['Evening', 'Morning']);
  for (const { id } of made) {
    expect(await namesIn(t.db, id)).toEqual([]);
  }
});

describe('deleting the course', () => {
  it('is refused while anyone was ever in it, and its groups keep their people', async () => {
    const [group] = await add('Morning', 'Ada', 'Bo');
    expect(await deleteCourse(t.db, c.actor, c.courseId)).toBe('has_enrolments');
    expect(await namesIn(t.db, group)).toEqual(['Ada', 'Bo']);
  });

  it('and restoring it brings back its groups', async () => {
    const courseId = await seedCourse(t.db, c.org);
    const asked = ['Morning', 'Evening'].map((name) => ({ name, personIds: [] }));
    const groupIds = await addCourseGroups(t.db, c.actor, courseId, asked);
    await addCourseGroupSet(t.db, c.actor, courseId, { name: 'Classes', groupIds });
    expect(await deleteCourse(t.db, c.actor, courseId)).toBe('deleted');
    expect(await restoreCourse(t.db, c.actor, courseId)).toMatchObject({ status: 'restored' });
    expect((await groupNames(courseId)).sort()).toEqual(['Evening', 'Morning']);
    const lists = await listCourseGroups(t.db, wholeOrganisation(c.org), courseId);
    expect(lists?.sets.map(({ groupIds: inSet }) => inSet.length)).toEqual([2]);
  });

  // A deletion leaves the enrollments alone, so only who was taken off the course is out.
  it('takes nobody out of its groups, but for who was taken off before', async () => {
    const [group] = await add('Morning', 'Ada', 'Bo');
    const userId = c.people.Ada;
    await removeEnrolment(t.db, { organisationId: c.org, courseId: c.courseId, userId });
    const course = eq(courses.id, c.courseId);
    await t.db.update(courses).set({ deletedAt: new Date(), published: false }).where(course);
    expect(await restoreCourse(t.db, c.actor, c.courseId)).toMatchObject({ status: 'restored' });
    expect(await namesIn(t.db, group)).toEqual(['Bo']);
  });
});
