import {
  completesCourse,
  courseGrade,
  gradeSettingsOf,
  type CourseGradeResult,
  type LessonScore,
  type ReportedScore,
} from '@open-lms/contracts';
import { listMarkedLessons, type Database, type GradedCourse, type PassRule } from '@open-lms/db';
import { toScore, withScores } from '../routes/reported-scores.js';

export interface Graded {
  scores: LessonScore[];
  /** Without a final score, so the grade leaves them out. */
  markedComplete: string[];
  grade: CourseGradeResult;
}

function gradedOf(
  course: GradedCourse,
  reported: readonly ReportedScore[],
  marked: ReadonlySet<string> | undefined,
): Graded {
  const inTheGrade = new Set(course.lessons.map(({ id }) => id));
  const scores = reported
    .map(({ item, ...score }) => ({ ...score, lessonId: item?.id ?? course.id }))
    .filter(({ lessonId }) => inTheGrade.has(lessonId));
  // Until it is final the content is still counting: a first right answer may be 25%.
  const final = scores.filter((score) => score.final);
  const byLesson = new Map(final.map(({ lessonId, scaled }) => [lessonId, scaled]));
  const markedComplete = course.lessons
    .map(({ id }) => id)
    .filter((id) => marked?.has(id) && typeof byLesson.get(id) !== 'number');
  const grade = courseGrade(gradeSettingsOf(course), byLesson, new Set(markedComplete));
  return { scores, markedComplete, grade };
}

/** The same grade as people are shown decides whether a course with a pass grade is completed. */
export const passesCourse: PassRule = (course, results, marked) =>
  completesCourse(
    gradeSettingsOf(course),
    gradedOf(course, results.flatMap(toScore), marked).grade,
  );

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
  const ids = people.map(({ enrolmentId }) => enrolmentId);
  const marked = await listMarkedLessons(db, organisationId, ids);
  return scored.map((one) => {
    const { scores, ...person } = one;
    return { ...person, ...gradedOf(course, scores, marked.get(one.enrolmentId)) };
  });
}
