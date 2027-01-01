import {
  completesCourse,
  courseGrade,
  gradeSettingsOf,
  type CourseGradeResult,
  type LessonScore,
  type ReportedScore,
} from '@open-lms/contracts';
import { type Database, type GradedCourse, type PassRule } from '@open-lms/db';
import { toScore, withScores } from '../routes/reported-scores.js';

export interface Graded {
  scores: LessonScore[];
  grade: CourseGradeResult;
}

function gradedOf(course: GradedCourse, reported: readonly ReportedScore[]): Graded {
  const inTheGrade = new Set(course.lessons.map(({ id }) => id));
  const scores = reported
    .map(({ item, ...score }) => ({ ...score, lessonId: item?.id ?? course.id }))
    .filter(({ lessonId }) => inTheGrade.has(lessonId));
  // Until it is final the content is still counting: a first right answer may be 25%.
  const final = scores.filter((score) => score.final);
  const byLesson = new Map(final.map(({ lessonId, scaled }) => [lessonId, scaled]));
  return { scores, grade: courseGrade(gradeSettingsOf(course), byLesson) };
}

/** The same grade as people are shown decides whether a course with a pass grade is completed. */
export const passesCourse: PassRule = (course, results) =>
  completesCourse(gradeSettingsOf(course), gradedOf(course, results.flatMap(toScore)).grade);

/** What a course says of its grade besides the lessons. */
export const rulesOf = ({ passPercent, categories, levels }: GradedCourse) => ({
  passPercent,
  categories,
  levels,
});

/** Adds to each enrolment in the course its scores and the course grade they make. */
export async function withGrades<T extends { enrolmentId: string }>(
  db: Database,
  organisationId: string,
  course: GradedCourse,
  people: readonly T[],
): Promise<(Omit<T, 'scores'> & Graded)[]> {
  const scored = await withScores(db, organisationId, people);
  return scored.map(({ scores, ...person }) => ({ ...person, ...gradedOf(course, scores) }));
}
