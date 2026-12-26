import { describe, expect, it } from 'vitest';
import { courseGrade, CourseGradeSettings } from '../course-grade.js';

const a = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const b = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const c = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const policy = (x: number, y: number, z: number) => ({
  enabled: true,
  weights: [
    { itemId: a, percent: x },
    { itemId: b, percent: y },
    { itemId: c, percent: z },
  ],
});
const settings = CourseGradeSettings.parse(policy(60, 30, 10));
describe('course grade', () => {
  it('leaves courses alone until grading is turned on', () => {
    expect(courseGrade(null, new Map())).toEqual({ status: 'off' });
    expect(courseGrade({ enabled: false }, new Map())).toEqual({ status: 'off' });
  });
  it.each([policy(60, 30, 0), policy(60, 30, 20), policy(-10, 90, 20), policy(60.5, 29.5, 10)])(
    'rejects invalid weights %o',
    (input) => {
      expect(CourseGradeSettings.safeParse(input).success).toBe(false);
    },
  );
  it('rejects a duplicate lesson even if the ID is written in capitals', () => {
    const repeated = policy(60, 30, 10);
    repeated.weights[1].itemId = a.toUpperCase();
    expect(CourseGradeSettings.safeParse(repeated).success).toBe(false);
  });
  it('uses item IDs and scaled scores, independent of lesson order', () => {
    expect(
      courseGrade(
        settings,
        new Map([
          [c, 1],
          [a, 0.9],
          [b, 0.8],
        ]),
      ),
    ).toEqual({ status: 'graded', score: 0.88 });
  });
  it('keeps missing scores separate from an earned zero and excludes zero weights', () => {
    expect(
      courseGrade(
        settings,
        new Map([
          [a, 0],
          [b, null],
        ]),
      ),
    ).toEqual({ status: 'pending', missing: [b, c] });
    expect(courseGrade(CourseGradeSettings.parse(policy(100, 0, 0)), new Map([[a, 0]]))).toEqual({
      status: 'graded',
      score: 0,
    });
  });
  it.each([
    [-1, 0.4],
    [-0.2, 0.4],
    [1.1, 0.9],
    [99, 0.9],
  ])('counts a reported score of %s within the lesson weight', (value, score) => {
    const half = CourseGradeSettings.parse(policy(50, 50, 0));
    expect(
      courseGrade(
        half,
        new Map([
          [a, value],
          [b, 0.8],
        ]),
      ),
    ).toEqual({ status: 'graded', score });
  });
  it('keeps a grade exactly on the pass mark despite uneven weights', () => {
    const uneven = CourseGradeSettings.parse(policy(1, 7, 92));
    expect(
      courseGrade(
        uneven,
        new Map([
          [a, 0.7],
          [b, 0.7],
          [c, 0.7],
        ]),
      ),
    ).toEqual({ status: 'graded', score: 0.7 });
  });
  it.each([NaN, Infinity, -Infinity])('does not show an invalid score of %s as a grade', (bad) => {
    expect(
      courseGrade(
        settings,
        new Map([
          [a, bad],
          [b, 1],
          [c, 1],
        ]),
      ),
    ).toEqual({ status: 'pending', missing: [a] });
  });
});
