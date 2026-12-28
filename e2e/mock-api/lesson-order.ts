// Lessons that open in order, by the same rule as the API: what was started stays open, and every
// other lesson waits for the last one before it that is still to be completed.
import { itemsOf, type MockEnrolment } from './courses.ts';

export interface LessonBefore {
  id: string;
  title: string;
  alternatives?: string[];
}

/** The lesson that one of a course has to wait for, if it has to. */
export function opensAfter(course: MockEnrolment, itemId: string): LessonBefore | undefined {
  return packageRule(course, itemId) ?? inOrder(course, itemId);
}
function packageRule(course: MockEnrolment, itemId: string): LessonBefore | undefined {
  if (course.course.prerequisite) {
    const items = itemsOf(course);
    const prior = items[3];
    const target = items[4];
    if (target?.course.id === itemId && !target.attempt && prior && !prior.completedAt) {
      const { id, title } = prior.course;
      return { id, title: 'you pass or complete "' + title + '"', alternatives: [id] };
    }
  }
  return undefined;
}
function inOrder(course: MockEnrolment, itemId: string): LessonBefore | undefined {
  if (!course.course.inOrder) {
    return undefined;
  }
  let toDo: LessonBefore | undefined;
  for (const { course: lesson, attempt, completedAt } of itemsOf(course)) {
    if (lesson.id === itemId) {
      return attempt === null && completedAt === null ? toDo : undefined;
    }
    if (completedAt === null) {
      toDo = { id: lesson.id, title: lesson.title };
    }
  }
  return undefined;
}
