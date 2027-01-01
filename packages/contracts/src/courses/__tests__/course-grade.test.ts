import { describe, expect, it } from 'vitest';
import {
  ChangeCourseGrades,
  courseGrade,
  CourseGradeSettings,
  gradeShares,
} from '../course-grade.js';

const a = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const b = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const c = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const policy = (x: number, y: number, z: number) => ({
  enabled: true,
  weights: [
    { itemId: a, weight: x },
    { itemId: b, weight: y },
    { itemId: c, weight: z },
  ],
});
const settings = CourseGradeSettings.parse(policy(60, 30, 10));
describe('course grade', () => {
  it('leaves courses alone until grading is turned on', () => {
    expect(courseGrade(null, new Map())).toEqual({ status: 'off' });
    expect(courseGrade({ enabled: false }, new Map())).toEqual({ status: 'off' });
  });
  it.each([policy(-10, 90, 20), policy(60.5, 29.5, 10), policy(101, 1, 1)])(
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
    ).toEqual({ status: 'pending', missing: [b, c], soFar: 0 });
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
    ).toEqual({ status: 'pending', missing: [a], soFar: 1 });
  });

  it.each([
    [1, 1, 1],
    [7, 7, 7],
    [100, 100, 100],
  ])('gives the plain average with equal weights of %i', (...weights) => {
    const scores = new Map([
      [a, 0.9],
      [b, 0.8],
      [c, 0.4],
    ]);
    const equal = CourseGradeSettings.parse(policy(...(weights as [number, number, number])));
    expect(courseGrade(equal, scores)).toEqual({ status: 'graded', score: 0.7 });
  });
  it('counts weights next to each other, whatever they add up to', () => {
    const scores = new Map([
      [a, 1],
      [b, 0],
      [c, 0],
    ]);
    for (const weights of [policy(3, 1, 0), policy(75, 25, 0)]) {
      const result = courseGrade(CourseGradeSettings.parse(weights), scores);
      expect(result).toEqual({ status: 'graded', score: 0.75 });
    }
  });
  it('leaves a lesson without a score out of the grade so far', () => {
    const scores = new Map([
      [a, 1],
      [b, 0.4],
    ]);
    const result = courseGrade(CourseGradeSettings.parse(policy(1, 2, 3)), scores);
    expect(result).toEqual({ status: 'pending', missing: [c], soFar: 0.6 });
    expect(courseGrade(settings, new Map())).toEqual({
      status: 'pending',
      missing: [a, b, c],
      soFar: null,
    });
  });
  it('does not wait for a lesson that was marked as completed without a score', () => {
    const equal = CourseGradeSettings.parse(policy(1, 1, 1));
    const scores = new Map<string, number | null>([
      [a, 0.9],
      [b, 0.5],
    ]);
    expect(courseGrade(equal, scores, new Set([c]))).toEqual({ status: 'graded', score: 0.7 });
    expect(courseGrade(equal, scores, new Set([b, c]))).toEqual({ status: 'graded', score: 0.7 });
    expect(courseGrade(equal, new Map([[a, 0.9]]), new Set([b]))).toEqual({
      status: 'pending',
      missing: [c],
      soFar: 0.9,
    });
  });
  it('has an end of its own when every lesson that counts was only marked', () => {
    const two = CourseGradeSettings.parse(policy(1, 1, 0));
    expect(courseGrade(two, new Map(), new Set([a, b]))).toEqual({ status: 'marked' });
    expect(courseGrade(two, new Map([[c, 1]]), new Set([a, b]))).toEqual({ status: 'marked' });
    expect(courseGrade(two, new Map([[a, 0]]), new Set([a, b]))).toEqual({
      status: 'graded',
      score: 0,
    });
  });
  it('gives no grade while nothing counts', () => {
    expect(courseGrade({ enabled: true, weights: [] }, new Map([[a, 1]]))).toEqual({
      status: 'pending',
      missing: [],
      soFar: null,
    });
  });
});

describe('a change of the grade settings', () => {
  const was = { enabled: false };
  it('needs one lesson that counts, unless grades are off', () => {
    expect(ChangeCourseGrades.safeParse({ was, settings: policy(0, 0, 0) }).success).toBe(false);
    expect(ChangeCourseGrades.safeParse({ was, settings: policy(0, 0, 1) }).success).toBe(true);
    expect(ChangeCourseGrades.safeParse({ was: policy(0, 0, 0), settings: was }).success).toBe(
      true,
    );
  });
});

it('shares the grade out by weight', () => {
  expect(gradeShares([2, 1, 1, 0])).toEqual([0.5, 0.25, 0.25, 0]);
  expect(gradeShares([0, 0])).toEqual([0, 0]);
});
