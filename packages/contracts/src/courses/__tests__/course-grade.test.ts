import { describe, expect, it } from 'vitest';
import {
  ChangeCourseGrades,
  completesCourse,
  courseGrade,
  CourseGradeSettings,
  gradeShares,
} from '../course-grade.js';
import { isAtLeast, levelOf } from '../grade-rules.js';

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
const EVERY_PERCENT = Array.from({ length: 101 }, (_, percent) => percent);
const ALMOST = 1e-9;

describe('a grade beside a whole percentage', () => {
  it('is enough at exactly that percentage, and not a little below it', () => {
    const wrong = EVERY_PERCENT.filter(
      (percent) => !isAtLeast(percent / 100, percent) || isAtLeast(percent / 100 - ALMOST, percent),
    );
    expect(wrong).toEqual([]);
  });

  it('is in the level that begins there, and not a little below it', () => {
    const wrong = EVERY_PERCENT.filter((from) => {
      const levels = [{ name: 'Good', from }];
      return (
        levelOf(levels, from / 100) !== 'Good' || levelOf(levels, from / 100 - ALMOST) !== undefined
      );
    });
    expect(wrong).toEqual([]);
  });
});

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
  expect(gradeShares([2, 1, 1, 0].map((weight) => ({ weight })))).toEqual([0.5, 0.25, 0.25, 0]);
  expect(gradeShares([{ weight: 0 }, { weight: 0 }])).toEqual([0, 0]);
});

const [practice, exam] = [
  'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
  'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
];
const grouped = (practiceWeight: number, examWeight: number, extra: object = {}) =>
  CourseGradeSettings.parse({
    enabled: true,
    weights: [
      { itemId: a, weight: 1, categoryId: practice },
      { itemId: b, weight: 3, categoryId: practice },
      { itemId: c, weight: 5, categoryId: exam },
    ],
    categories: [
      { id: practice, name: 'Practice', weight: practiceWeight },
      { id: exam, name: 'Final test', weight: examWeight },
    ],
    ...extra,
  });
const scored = (...all: [string, number][]) => new Map(all);

describe('categories', () => {
  it('weigh the average of each, in which the lessons count as they do without', () => {
    const grade = courseGrade(grouped(40, 60), scored([a, 1], [b, 0.6], [c, 0.5]));
    expect(grade).toEqual({
      status: 'graded',
      score: 0.58,
      categories: [
        { id: practice, score: 0.7, final: true },
        { id: exam, score: 0.5, final: true },
      ],
    });
  });

  it('are left out while they have no score, and one of weight 0 is not waited for', () => {
    expect(courseGrade(grouped(40, 60), scored([a, 1]))).toMatchObject({
      status: 'pending',
      missing: [b, c],
      soFar: 1,
      categories: [
        { score: 1, final: false },
        { score: null, final: false },
      ],
    });
    const oneCounts = courseGrade(grouped(0, 1), scored([c, 0.5]));
    expect(oneCounts).toMatchObject({ status: 'graded', score: 0.5 });
  });

  it('do not wait for one whose lessons were all marked as completed, and say so', () => {
    const grade = courseGrade(grouped(40, 60), scored([a, 1], [b, 0.6]), new Set([c]));
    expect(grade).toEqual({
      status: 'graded',
      score: 0.7,
      categories: [
        { id: practice, score: 0.7, final: true },
        { id: exam, score: null, final: false, marked: true },
      ],
    });
    expect(courseGrade(grouped(40, 60), new Map(), new Set([a, b, c]))).toMatchObject({
      status: 'marked',
      categories: [{ marked: true }, { marked: true }],
    });
  });

  it('give the grade of today when there is only one, whatever its weight', () => {
    const scores = scored([a, 1 / 3], [b, 2 / 3], [c, 0.71]);
    const plain = CourseGradeSettings.parse(policy(1, 7, 3));
    const weights = policy(1, 7, 3).weights.map((row) => ({ ...row, categoryId: practice }));
    const categories = [{ id: practice, name: 'All', weight: 7 }];
    expect(courseGrade({ enabled: true, weights, categories }, scores)).toMatchObject(
      courseGrade(plain, scores),
    );
  });

  it('share the grade out, and a lesson in none has no share', () => {
    const lessons = [
      { weight: 1, categoryId: practice },
      { weight: 3, categoryId: practice },
      { weight: 9 },
    ];
    const categories = [
      { id: practice, name: 'Practice', weight: 40 },
      { id: exam, name: 'Empty', weight: 60 },
    ];
    expect(gradeShares(lessons, categories)).toEqual([0.25, 0.75, 0]);
  });

  it('refuse an unknown one, a name used twice, and a grade in which nothing counts', () => {
    const { weights } = policy(1, 1, 1);
    const unknown = { enabled: true, weights: [{ ...weights[0], categoryId: exam }] };
    expect(CourseGradeSettings.safeParse(unknown).success).toBe(false);
    const categories = [
      { id: practice, name: 'Same', weight: 1 },
      { id: exam, name: 'same ', weight: 1 },
    ];
    expect(CourseGradeSettings.safeParse({ ...policy(1, 1, 1), categories }).success).toBe(false);
    const change = { was: { enabled: false }, settings: grouped(0, 0) };
    expect(ChangeCourseGrades.safeParse(change).success).toBe(false);
  });
});

describe('a pass grade', () => {
  const pass = (percent: number) => grouped(1, 1, { passPercent: percent });
  const done = (rules: CourseGradeSettings, scores: Map<string, number>) =>
    completesCourse(rules, courseGrade(rules, scores));

  it('is met by a final grade at it or above, and by no grade so far', () => {
    const at70 = scored([a, 0.7], [b, 0.7], [c, 0.7]);
    expect(done(pass(70), at70)).toBe(true);
    expect(done(pass(71), at70)).toBe(false);
    expect(done(pass(70), scored([a, 1], [b, 1]))).toBe(false);
  });

  it('goes by the scores beside a lesson that was marked, and by none when all were', () => {
    const marked = (ids: string[], scores: Map<string, number>) =>
      completesCourse(pass(70), courseGrade(pass(70), scores, new Set(ids)));
    expect(marked([c], scored([a, 0.5], [b, 0.5]))).toBe(false);
    expect(marked([c], scored([a, 0.7], [b, 0.7]))).toBe(true);
    expect(marked([a, b, c], new Map())).toBe(true);
  });

  it('stops nobody without one, with grades off, or where nothing counts', () => {
    expect(done(grouped(1, 1), new Map())).toBe(true);
    expect(done({ enabled: false }, new Map())).toBe(true);
    expect(done({ enabled: true, weights: [], passPercent: 70 }, new Map())).toBe(true);
  });

  it.each([0, 101, 69.5])('cannot be %s percent', (passPercent) => {
    const rules = { ...policy(1, 1, 1), passPercent };
    expect(CourseGradeSettings.safeParse(rules).success).toBe(false);
  });
});

describe('named levels', () => {
  const levels = [
    { name: 'Developing', from: 0 },
    { name: 'Competent', from: 60 },
    { name: 'Proficient', from: 85 },
  ];
  it.each([
    [0, 'Developing'],
    [0.5999, 'Developing'],
    [0.6, 'Competent'],
    [0.85, 'Proficient'],
    [1, 'Proficient'],
  ])('call a grade of %s %s', (score, name) => {
    expect(levelOf(levels, score)).toBe(name);
  });
  it('are none in a course that names none', () => {
    expect(levelOf(undefined, 1)).toBeUndefined();
  });
  it.each([
    { wrong: [levels[1], levels[2]] },
    { wrong: [levels[0], levels[2], levels[1]] },
    { wrong: [levels[0], { name: 'developing', from: 50 }] },
    { wrong: [levels[0], { name: ' ', from: 50 }] },
  ])('start at 0, go up, and have names of their own: $wrong', ({ wrong }) => {
    const rules = { ...policy(1, 1, 1), levels: wrong };
    expect(CourseGradeSettings.safeParse(rules).success).toBe(false);
  });
});
