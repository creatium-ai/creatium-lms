import { describe, expect, it } from 'vitest';
import { LearnersFileQuery } from '../course-learners-query.js';
import {
  ChangeCourseGroupBody,
  ChangeCourseGroupSetBody,
  COURSE_GROUP_LIMITS,
  NewCourseGroupBody,
  NewCourseGroupSetBody,
  SplitCourseBody,
  SplitCourseQuery,
} from '../course-groups.js';

const id = (n: number) => `11111111-1111-4111-8111-${String(n).padStart(12, '0')}`;
const people = (count: number, from = 0) =>
  Array.from({ length: count }, (_, index) => id(from + index));
const { people: MOST, groups: MOST_GROUPS } = COURSE_GROUP_LIMITS;

describe('one group', () => {
  it('has its people once, and starts empty', () => {
    expect(NewCourseGroupBody.parse({ name: ' Morning ' })).toEqual({
      name: 'Morning',
      personIds: [],
    });
    const twice = NewCourseGroupBody.parse({ name: 'Morning', personIds: [id(1), id(1)] });
    expect(twice.personIds).toEqual([id(1)]);
  });

  it('can only lose people, or only get a name', () => {
    expect(ChangeCourseGroupBody.safeParse({ add: [], remove: [id(1)] }).success).toBe(true);
    expect(ChangeCourseGroupBody.safeParse({ name: 'Morning' }).success).toBe(true);
  });

  it.each([
    ['nothing at all', { was: 'Morning', add: [], remove: [] }],
    ['the same person both ways', { add: [id(1)], remove: [id(1)] }],
    ['too many people in all', { add: people(MOST), remove: [id(MOST)] }],
    ['no name', { name: '  ' }],
  ])('is not changed by %s', (_what, body) => {
    expect(ChangeCourseGroupBody.safeParse(body).success).toBe(false);
  });
});

describe('an even split', () => {
  it('makes 2 to 100 groups', () => {
    const fits = (into: unknown) => SplitCourseQuery.safeParse({ into }).success;
    expect(['1', '2', MOST_GROUPS, MOST_GROUPS + 1, 'x'].map(fits)).toEqual([
      ...[false, true, true, false, false],
    ]);
  });

  it('puts at most 500 people in all its groups together', () => {
    const half = MOST / 2;
    const into = (second: number) => ({
      groups: [
        { name: 'Group 1', personIds: people(half) },
        { name: 'Group 2', personIds: people(second, half) },
      ],
    });
    expect(SplitCourseBody.safeParse(into(half)).success).toBe(true);
    expect(SplitCourseBody.safeParse(into(half + 1)).success).toBe(false);
  });
});

it('a set has at least two different groups', () => {
  const fits = (groupIds: string[]) =>
    NewCourseGroupSetBody.safeParse({ name: 'Day', groupIds }).success;
  expect([fits([id(1), id(2)]), fits([id(1)]), fits([id(1), id(1)])]).toEqual([true, false, false]);
  expect(ChangeCourseGroupSetBody.safeParse({ was: { name: 'Day' } }).success).toBe(false);
});

it('the people of a course are filtered by one of its groups, a set, a team or a group', () => {
  const names = ['courseGroupId', 'courseGroupSetId', 'unitId', 'groupId'];
  for (const name of names) {
    expect(LearnersFileQuery.safeParse({ [name]: id(1) }).success).toBe(true);
    const other = names.find((one) => one !== name)!;
    const both = { [name]: id(1), [other]: id(2) };
    expect(LearnersFileQuery.safeParse(both).success).toBe(false);
  }
});
