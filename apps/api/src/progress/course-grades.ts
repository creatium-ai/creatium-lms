import {
  completesCourse,
  courseGrade,
  gradeSettingsOf,
  type CourseGradeResult,
  type LessonScore,
  type ReportedScore,
} from '@open-lms/contracts';
import {
  lessonsNotFor,
  listMarkedLessons,
  type Database,
  type GradedCourse,
  type PassRule,
} from '@open-lms/db';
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
  const ids = people.map(({ enrolmentId }) => enrolmentId);
  const others = await lessonsNotFor(db, organisationId, ids);
  const scored = await withScores(db, organisationId, people);
  const marked = await listMarkedLessons(db, organisationId, ids);
  return scored.map((one) => {
    const { scores, ...person } = one;
    // A lesson for other people is no part of this grade, so it does not wait for one.
    const isOther = (id: string) => others.get(one.enrolmentId)?.has(id) ?? false;
    const lessons = course.lessons.filter(({ id }) => !isOther(id));
    const graded = gradedOf({ ...course, lessons }, scores, marked.get(one.enrolmentId));
    return { ...person, ...graded };
  });
}
