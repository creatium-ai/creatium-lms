import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { deactivate } from '../../../__tests__/course-seeds.js';
import {
  openTestDb,
  personValues,
  seedOrganisation,
  seedUnit,
  type OpenTestDb,
} from '../../../__tests__/test-db.js';
import { courseGroups, enrolments, orgUnitMembers, users } from '../../../schema.js';
import { type UnitScope, wholeOrganisation } from '../../../unit-scope.js';
import { type Among } from '../../course-scope.js';
import { listCourseLearners } from '../../lists.js';
import { addCourseGroups, deleteCourseGroup } from '../change.js';
import { listCoursePeople } from '../people.js';
import { courseGroupName, courseGroupSetName, listCourseGroups } from '../read.js';
import { addCourseGroupSet, changeCourseGroupSet, deleteCourseGroupSet } from '../sets.js';
import { MAX_PEOPLE_SPLIT, splitCourse } from '../split.js';
import { type Classroom, recorded, seedClassroom, whyNot } from './world.js';

let t: OpenTestDb;
let c: Classroom;
let everyone: UnitScope;
/** Sees Ada alone. */
let managing: UnitScope;
/** Ada and Bo, Bo and Cy, and Dee. */
let morning: string;
let evening: string;
let night: string;
let classes: string;

beforeAll(async () => {
  t = await openTestDb();
  c = await seedClassroom(t.db);
  everyone = wholeOrganisation(c.org);
  const unit = await seedUnit(t.db, c.org);
  await t.db
    .insert(orgUnitMembers)
    .values({ organisationId: c.org, orgUnitId: unit, userId: c.people.Ada });
  managing = { organisationId: c.org, units: [unit] };
  const { Ada, Bo, Cy, Dee } = c.people;
  [morning, evening, night] = await addCourseGroups(t.db, c.actor, c.courseId, [
    { name: 'Morning', personIds: [Ada, Bo] },
    { name: 'Evening', personIds: [Bo, Cy] },
    { name: 'Night', personIds: [Dee] },
  ]);
  const set = { name: 'Day classes', groupIds: [morning, evening] };
  classes = await addCourseGroupSet(t.db, c.actor, c.courseId, set);
});
afterAll(() => t.close());

describe('the groups and sets of a course', () => {
  it('are in order of name, and a set counts who is in two of its groups once', async () => {
    expect(await listCourseGroups(t.db, everyone, c.courseId)).toEqual({
      groups: [
        { id: evening, name: 'Evening', people: 2 },
        { id: morning, name: 'Morning', people: 2 },
        { id: night, name: 'Night', people: 1 },
      ],
      sets: [
        {
          id: classes,
          name: 'Day classes',
          people: 3,
          groupIds: expect.toSatisfy((ids: string[]) =>
            [morning, evening].every((id) => ids.includes(id)),
          ) as string[],
        },
      ],
    });
  });

  it('are for a manager those with their own people, who alone are counted', async () => {
    expect(await listCourseGroups(t.db, managing, c.courseId)).toEqual({
      groups: [{ id: morning, name: 'Morning', people: 1 }],
      sets: [{ id: classes, name: 'Day classes', people: 1, groupIds: [morning] }],
    });
    const named = (id: string) => courseGroupName(t.db, managing, { courseId: c.courseId, id });
    expect([await named(morning), await named(night)]).toEqual(['Morning', undefined]);
  });

  it('are unknown to another company', async () => {
    const theirs = wholeOrganisation(await seedOrganisation(t.db));
    expect(await listCourseGroups(t.db, theirs, c.courseId)).toBeUndefined();
    const asked = { courseId: c.courseId, id: classes };
    expect(await courseGroupSetName(t.db, theirs, asked)).toBeUndefined();
    expect(await courseGroupSetName(t.db, everyone, asked)).toBe('Day classes');
  });
});

describe('the people of a course in one of its groups', () => {
  const names = async (among: Among, scope = everyone) =>
    (await listCourseLearners(t.db, {
      scope,
      courseId: c.courseId,
      limit: 50,
      ...among,
    }))!.items.map(({ displayName }) => displayName);

  it('are those of the group, and of a set each of them once', async () => {
    expect(await names({ courseGroupId: morning })).toEqual(['Ada', 'Bo']);
    expect(await names({ courseGroupSetId: classes })).toEqual(['Ada', 'Bo', 'Cy']);
  });

  it('are for a manager only their own', async () => {
    expect(await names({ courseGroupSetId: classes }, managing)).toEqual(['Ada']);
  });
});

it('finds people of the course to choose from, and says who is in the group', async () => {
  const key = { organisationId: c.org, courseId: c.courseId, groupId: morning };
  const first = (await listCoursePeople(t.db, key, { limit: 3 }))!;
  expect(first.people.map(({ displayName, inGroup }) => [displayName, inGroup])).toEqual([
    ['Ada', true],
    ['Bo', true],
    ['Cy', false],
  ]);
  const rest = await listCoursePeople(t.db, key, { limit: 3, after: first.next! });
  expect(rest!.people.map(({ displayName }) => displayName)).toEqual(['Dee']);
  const found = await listCoursePeople(t.db, key, { limit: 3, search: 'cy' });
  expect(found!.people.map(({ displayName }) => displayName)).toEqual(['Cy']);
});

describe('an even split', () => {
  const split = async (room: Classroom, into: number) =>
    (await splitCourse(t.db, { organisationId: room.org, courseId: room.courseId }, into))!.map(
      ({ name, people }) => [name, ...people.map(({ displayName }) => displayName)],
    );

  it('goes round by name, and saves nothing', async () => {
    const room = await seedClassroom(t.db);
    expect(await split(room, 3)).toEqual([
      ['Group 1', 'Ada', 'Dee'],
      ['Group 2', 'Bo'],
      ['Group 3', 'Cy'],
    ]);
    const made = await t.db
      .select()
      .from(courseGroups)
      .where(eq(courseGroups.courseId, room.courseId));
    expect(made).toEqual([]);
  });

  it('passes over names the course has, and people whose account is off', async () => {
    const room = await seedClassroom(t.db);
    await addCourseGroups(t.db, room.actor, room.courseId, [{ name: 'group 1', personIds: [] }]);
    await deactivate(t.db, room.people.Bo);
    expect(await split(room, 2)).toEqual([
      ['Group 2', 'Ada', 'Dee'],
      ['Group 3', 'Cy'],
    ]);
  });

  it('needs a person for each group, and room for the groups', async () => {
    const room = await seedClassroom(t.db);
    expect(await whyNot(split(room, 5))).toBe('too_few_people');
    const many = Array.from({ length: 99 }, (_, at) => ({ name: `G${at}`, personIds: [] }));
    await addCourseGroups(t.db, room.actor, room.courseId, many);
    expect(await whyNot(split(room, 2))).toBe('too_many');
  });

  it('is for as many people as one change may put in groups, and no more', async () => {
    const room = await seedClassroom(t.db);
    const { org: organisationId, courseId } = room;
    const join = async (count: number) => {
      const people = Array.from({ length: count }, () => personValues(organisationId));
      const added = await t.db.insert(users).values(people).returning({ id: users.id });
      await t.db
        .insert(enrolments)
        .values(added.map(({ id: userId }) => ({ organisationId, courseId, userId })));
    };
    await join(MAX_PEOPLE_SPLIT - Object.keys(room.people).length);
    expect(await whyNot(split(room, 2))).toBe('done');
    await join(1);
    expect(await whyNot(split(room, 2))).toBe('too_many_people');
  });
});

describe('a set of groups', () => {
  it('changes, and is refused when someone else changed it first', async () => {
    const room = await seedClassroom(t.db);
    const ids = await addCourseGroups(
      t.db,
      room.actor,
      room.courseId,
      ['A', 'B', 'C'].map((name) => ({ name, personIds: [] })),
    );
    const before = { name: 'All', groupIds: ids.slice(0, 2) };
    const setId = await addCourseGroupSet(t.db, room.actor, room.courseId, before);
    const place = { courseId: room.courseId, setId };
    const change = { name: 'Every class', groupIds: ids, was: before };
    await changeCourseGroupSet(t.db, room.actor, place, change);
    const late = { groupIds: [ids[0], ids[2]], was: before };
    expect(await whyNot(changeCourseGroupSet(t.db, room.actor, place, late))).toBe(
      'groups_changed',
    );
    const renamed = { name: 'Mine', was: before };
    expect(await whyNot(changeCourseGroupSet(t.db, room.actor, place, renamed))).toBe(
      'name_changed',
    );
    await deleteCourseGroup(t.db, room.actor, { courseId: room.courseId, groupId: ids[0] });
    const scope = wholeOrganisation(room.org);
    const { sets } = (await listCourseGroups(t.db, scope, room.courseId))!;
    expect(sets[0].groupIds.toSorted()).toEqual(ids.slice(1).toSorted());
    await deleteCourseGroupSet(t.db, room.actor, place);
    expect((await listCourseGroups(t.db, scope, room.courseId))!.groups).toHaveLength(2);
    expect((await recorded(t.db, room.org)).slice(3)).toEqual([
      ['course.group_set_added', { groupSet: 'All', groups: '2' }],
      [
        'course.group_set_changed',
        { groupSet: 'Every class', previousGroupSet: 'All', groups: '3' },
      ],
      ['course.group_deleted', { courseGroup: 'A', people: '0' }],
      ['course.group_set_deleted', { groupSet: 'Every class', groups: '2' }],
    ]);
  });

  it('takes only groups of its own course', async () => {
    const room = await seedClassroom(t.db);
    const set = { name: 'All', groupIds: [morning, evening] };
    expect(await whyNot(addCourseGroupSet(t.db, room.actor, room.courseId, set))).toBe('no_group');
  });
});
