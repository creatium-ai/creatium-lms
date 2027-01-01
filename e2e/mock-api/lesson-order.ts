// Lessons that open in order, by the same rule as the API: what was started stays open, and every
// other lesson waits for the last one before it that is still to be completed.
import { itemsOf, type MockEnrolment } from './courses.ts';

export interface LessonBefore {
  id: string;
  title: string;
  condition?: string;
  alternatives?: string[];
  opensAt?: string;
}

/** The day a lesson opens, if it has not come. */
const dayOf = ({ opensAt }: MockEnrolment['course']): string | undefined =>
  opensAt && Date.parse(opensAt) > Date.now() ? opensAt : undefined;

/** The day that whoever waits for this lesson reads: its own, or that of one before it. */
function dayFrom(lesson: MockEnrolment['course'], before?: LessonBefore) {
  const opensAt = dayOf(lesson) ?? before?.opensAt;
  return opensAt ? { opensAt } : {};
}

/** The lesson that one of a course has to wait for, if it has to. */
export function opensAfter(course: MockEnrolment, itemId: string): LessonBefore | undefined {
  const own = itemsOf(course).find(({ course: item }) => item.id === itemId)?.course;
  const opensAt = own && dayOf(own);
  if (own && opensAt) {
    return { id: own.id, title: own.title, alternatives: [], opensAt };
  }
  const rule = packageRule(course, itemId);
  const before = inOrder(course, itemId);
  if (!before) {
    return rule;
  }
  const canContinue = itemsOf(course).some(
    ({ course: item, completedAt }) =>
      !completedAt && !packageRule(course, item.id) && !inOrder(course, item.id),
  );
  if (!canContinue) {
    return rule;
  }
  if (rule) {
    return {
      ...before,
      condition: 'you finish "' + before.title + '" and ' + rule.condition,
      alternatives: [before.id, rule.id],
    };
  }
  return before;
}
function packageRule(course: MockEnrolment, itemId: string): LessonBefore | undefined {
  if (course.course.prerequisite) {
    const items = itemsOf(course);
    const prior = items[3];
    const target = items[4];
    if (target?.course.id === itemId && !target.attempt && prior && !prior.completedAt) {
      const { id, title } = prior.course;
      return { id, title, condition: 'you pass or complete "' + title + '"', alternatives: [id] };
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
    if (!lesson.optional && completedAt === null) {
      toDo = { id: lesson.id, title: lesson.title, ...dayFrom(lesson, toDo) };
    }
  }
  return undefined;
}
