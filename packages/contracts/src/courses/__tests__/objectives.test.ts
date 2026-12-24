import { describe, expect, it } from 'vitest';
import {
  CreateCourseBody,
  MAX_OBJECTIVE_LENGTH,
  MAX_OBJECTIVES,
  UpdateCourseBody,
} from '../course.js';

const lines = (count: number) => Array.from({ length: count }, (_, at) => `Objective ${at + 1}`);
const pathsOf = (objectives: unknown) =>
  CreateCourseBody.safeParse({ title: 'T', objectives }).error?.issues.map(({ path }) => path);

describe('the learning objectives of a course', () => {
  it('are trimmed, and empty lines are dropped before they are counted', () => {
    const objectives = ['  Ask better questions ', '', '   ', ...lines(MAX_OBJECTIVES - 1)];
    expect(CreateCourseBody.parse({ title: 'T', objectives }).objectives).toEqual([
      'Ask better questions',
      ...lines(MAX_OBJECTIVES - 1),
    ]);
  });

  it('may be as long as the limit, and one letter more names the line', () => {
    const longest = 'a'.repeat(MAX_OBJECTIVE_LENGTH);
    expect(pathsOf([` ${longest} `])).toBeUndefined();
    expect(pathsOf(['Fine', `${longest}a`])).toEqual([['objectives', 1]]);
  });

  it('are refused as a whole when there are too many', () => {
    expect(pathsOf(lines(MAX_OBJECTIVES))).toBeUndefined();
    expect(pathsOf(lines(MAX_OBJECTIVES + 1))).toEqual([['objectives']]);
  });

  it.each([
    ['a line break', ['One\nTwo']],
    ['a NUL', ['One\u0000']],
    ['a number', [7]],
    ['one text', 'One'],
    ['nothing', null],
  ])('are refused with %s', (_, objectives) => {
    expect(CreateCourseBody.safeParse({ title: 'T', objectives }).success).toBe(false);
  });

  it('can be the only change, also to take them all away, and are not made up', () => {
    expect(UpdateCourseBody.parse({ objectives: [] })).toEqual({ objectives: [] });
    expect(UpdateCourseBody.parse({ title: 'T' })).toEqual({ title: 'T' });
  });
});
