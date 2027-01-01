// Grades of courses, as the real API answers them. Every course has the same two scored lessons.
import {
  ChangeCourseGrades,
  courseGrade,
  gradeSettingsOf,
  type CourseGrading,
  type CourseGradeSettings,
  type GradebookRow,
  type GradedLesson,
  type LessonScore,
  type MyCourseGrades,
} from '@open-lms/contracts';
import { failure, type Answer } from './answers.ts';
import type { Enrolled } from './courses-data.ts';
import { csvOf } from './learner-file.ts';
import { MODULE_COURSES } from './module-courses.ts';

const LESSONS: GradedLesson[] = [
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
      const scores = scoresAt(index);
      return {
        ...{ enrolmentId, userId, displayName, email, scores },
        ...{ markedComplete: [], grade: gradeOf(grading, scores) },
      };
    });
  const { hasScores: _seen, ...shown } = grading;
  return { ...shown, people };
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
  const scores = scoresAt(1);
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
