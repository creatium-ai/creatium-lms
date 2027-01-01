// Grades of courses, as the real API answers them. Every course has the same two scored lessons.
import {
  ChangeCourseGrades,
  CorrectGradeBody,
  courseGrade,
  gradeSettingsOf,
  type CourseGrading,
  type CourseGradeSettings,
  type GradeCorrection,
  type GradebookRow,
  type GradedLesson,
  type LessonGrade,
  type LessonScore,
  type MyCourseGrades,
} from '@open-lms/contracts';
import { failure, type Answer } from './answers.ts';
import type { Enrolled } from './courses-data.ts';
import { csvOf } from './learner-file.ts';
import { MODULE_COURSES } from './module-courses.ts';

export const LESSONS: GradedLesson[] = [
  { id: '7a7a7a7a-0000-4000-8000-000000000001', title: 'Safety quiz', weight: 1 },
  { id: '7a7a7a7a-0000-4000-8000-000000000002', title: 'Final test', weight: 1 },
];
const START: CourseGrading = { enabled: false, lessons: LESSONS, hasScores: true };
const saved = new Map<string, CourseGrading>();
const keyOf = (token: string, courseId: string): string => `${token} ${courseId}`;
const gradingOf = (token: string, courseId: string): CourseGrading =>
  saved.get(keyOf(token, courseId)) ?? START;

export const readGrading = (token: string, courseId: string): Answer => ({
  status: 200,
  body: gradingOf(token, courseId),
});

type Enabled = Extract<CourseGradeSettings, { enabled: true }>;

function changed(now: CourseGrading, { weights, ...rules }: Enabled): CourseGrading {
  const lessons = now.lessons.map(({ id, title, weight }) => {
    const { itemId: _id, ...row } = weights.find(({ itemId }) => itemId === id) ?? { weight };
    return { id, title, ...row };
  });
  return { ...rules, lessons, hasScores: now.hasScores };
}

export function saveGrading(token: string, courseId: string, body: unknown): Answer {
  const input = ChangeCourseGrades.safeParse(body);
  if (!input.success) {
    return failure('validation_failed');
  }
  const { settings } = input.data;
  const now = gradingOf(token, courseId);
  const next = settings.enabled ? changed(now, settings) : { ...now, enabled: false };
  saved.set(keyOf(token, courseId), next);
  return { status: 200, body: next };
}

const scoreIn = (lesson: GradedLesson, scaled: number): LessonScore => ({
  lessonId: lesson.id,
  scaled,
  raw: null,
  verdict: scaled >= 0.5 ? 'passed' : 'failed',
  final: true,
});

/** The first person has both scores, the second only one, the third none, and so on. */
const scoresAt = (index: number): LessonScore[] =>
  [scoreIn(LESSONS[0], 0.9), scoreIn(LESSONS[1], 0.4)].slice(0, 2 - (index % 3));

/** By token, course, person and lesson, the newest first. */
const corrections = new Map<string, GradeCorrection[]>();
type OfPerson = Record<'token' | 'courseId' | 'userId', string>;
const correctionsOf = ({ token, courseId, userId }: OfPerson, lessonId: string) =>
  corrections.get([token, courseId, userId, lessonId].join(' ')) ?? [];

const byTrainer = (lessonId: string, score: number): LessonScore => ({
  lessonId,
  scaled: score / 100,
  raw: score,
  verdict: null,
  final: true,
  corrected: true,
});

/** The scores as the lessons reported them, with what a trainer made of each. */
const correctedIn = (who: OfPerson, scores: readonly LessonScore[]): LessonScore[] =>
  LESSONS.flatMap(({ id }) => {
    const score = correctionsOf(who, id)[0]?.score ?? null;
    return score === null
      ? scores.filter(({ lessonId }) => lessonId === id)
      : [byTrainer(id, score)];
  });

const gradeOf = (grading: CourseGrading, scores: readonly LessonScore[]) =>
  courseGrade(
    gradeSettingsOf(grading),
    new Map(scores.map(({ lessonId, scaled }) => [lessonId, scaled])),
  );

/** What the gradebook says besides its people, and a row for each of those who have the course. */
export function gradebookOf(token: string, courseId: string, rows: readonly Enrolled[]) {
  const grading = gradingOf(token, courseId);
  const people = rows
    .filter(({ removedAt }) => removedAt === null)
    .map(({ enrolmentId, userId, displayName, email }, index): GradebookRow => {
      const scores = correctedIn({ token, courseId, userId }, scoresAt(index));
      return {
        ...{ enrolmentId, userId, displayName, email, scores },
        ...{ markedComplete: [], grade: gradeOf(grading, scores) },
      };
    });
  const { hasScores: _seen, ...shown } = grading;
  return { ...shown, people };
}

type Asked = OfPerson & { lessonId: string; rows: readonly Enrolled[] };

/** One score with its corrections. Undefined for a person or a lesson that is not in the book. */
export function lessonGradeOf({ rows, lessonId, ...who }: Asked): LessonGrade | undefined {
  const index = rows
    .filter(({ removedAt }) => removedAt === null)
    .findIndex(({ userId }) => userId === who.userId);
  if (index < 0 || !LESSONS.some(({ id }) => id === lessonId)) {
    return undefined;
  }
  const found = scoresAt(index).find((score) => score.lessonId === lessonId);
  const corrected = correctionsOf(who, lessonId);
  if (!found) {
    return { reported: null, corrections: corrected };
  }
  const { lessonId: _lesson, ...reported } = found;
  return { reported, corrections: corrected };
}

export function readLessonGrade(asked: Asked): Answer {
  const body = lessonGradeOf(asked);
  return body ? { status: 200, body } : failure('not_found');
}

export function correctLessonGrade(asked: Asked, body: unknown): Answer {
  const input = CorrectGradeBody.safeParse(body);
  const now = lessonGradeOf(asked);
  if (!input.success || !now) {
    return failure(now ? 'validation_failed' : 'not_found');
  }
  const { seen, score, reason } = input.data;
  if (seen !== now.corrections.length) {
    return failure('conflict');
  }
  const made = { score, reason, correctedAt: new Date().toISOString(), byName: 'Mock trainer' };
  const { token, courseId, userId, lessonId } = asked;
  const all = [{ ...made, number: seen + 1 }, ...now.corrections];
  corrections.set([token, courseId, userId, lessonId].join(' '), all);
  return readLessonGrade(asked);
}

/** The gradebook as a file. The real one is tested where it is made. */
export const gradebookFile = (token: string, courseId: string, rows: readonly Enrolled[]): Answer =>
  csvOf(
    ['Name'],
    gradebookOf(token, courseId, rows).people.map(({ displayName }) => [displayName ?? '']),
  );

/** The only course of the mock's learner that gives a grade. */
export function myGrades(courseId: string): MyCourseGrades {
  if (courseId !== MODULE_COURSES.grown) {
    return { enabled: false };
  }
  // A trainer changed the first one.
  const scores = [byTrainer(LESSONS[0].id, 90)];
  const lessons = LESSONS.map((lesson, index) => ({ ...lesson, weight: 3 - 2 * index }));
  const rules = { enabled: true as const, lessons, passPercent: 70 };
  return {
    ...rules,
    scores,
    markedComplete: [],
    grade: gradeOf({ ...rules, hasScores: true }, scores),
    completed: false,
  };
}
