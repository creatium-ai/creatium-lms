import { describe, expect, it } from 'vitest';
import { wayBetween, type Step } from '../circle.js';

const steps = (...pairs: string[]): Step[] => pairs.map((pair) => ({ from: pair[0], to: pair[1] }));

describe('the way from one course to another over the rules', () => {
  it.each<[string, Step[], string, string, string[] | undefined]>([
    ['is none without rules', [], 'a', 'b', undefined],
    ['is one step for one rule', steps('ab'), 'a', 'b', ['a', 'b']],
    ['goes one way only', steps('ab'), 'b', 'a', undefined],
    ['goes over the courses between', steps('ab', 'bc', 'cd'), 'a', 'd', ['a', 'b', 'c', 'd']],
    ['is the shortest of several', steps('ab', 'bc', 'cd', 'bd'), 'a', 'd', ['a', 'b', 'd']],
    ['is the course itself when both are the same', steps('ab'), 'a', 'a', ['a']],
    ['ends when the rules go in a circle already', steps('ab', 'ba', 'bc'), 'a', 'd', undefined],
  ])('%s', (_what, given, from, to, way) => {
    expect(wayBetween(given, from, to)).toEqual(way);
  });

  it('reconstructs the ordered path through 20,000 rules', () => {
    const courses = Array.from({ length: 20_001 }, (_, index) => `course-${index}`);
    const given = courses.slice(1).map((to, index) => ({ from: courses[index], to }));

    expect(wayBetween(given, courses[0], courses[20_000])).toEqual(courses);
  });

  it('keeps the first shortest path among thousands of courses with one prerequisite', () => {
    const wide = Array.from({ length: 4_096 }, (_, index) => ({
      from: 'start',
      to: `course-${index}`,
    }));
    const given = [
      ...wide,
      { from: 'course-4095', to: 'finish' },
      { from: 'course-0', to: 'finish' },
    ];
    expect(wayBetween(given, 'start', 'finish')).toEqual(['start', 'course-0', 'finish']);
    expect(wayBetween([...given, { from: 'start', to: 'finish' }], 'start', 'finish')).toEqual([
      'start',
      'finish',
    ]);
  });

  it('is found at once among rules that meet again and again', () => {
    // Two courses at every level, each after both of the level above: 2^30 ways.
    const levels = Array.from({ length: 30 }, (_, level) => level);
    const given = levels.flatMap((level) =>
      ['l', 'r'].flatMap((from) =>
        ['l', 'r'].map((to) => ({ from: `${from}${level}`, to: `${to}${level + 1}` })),
      ),
    );

    expect(wayBetween(given, 'l0', 'r30')).toHaveLength(31);
    expect(wayBetween(given, 'l0', 'elsewhere')).toBeUndefined();
  });
});
