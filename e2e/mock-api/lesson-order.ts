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

/** Closed by itself: it is for other people, or its day has not come. */
function closedItself(course: MockEnrolment, itemId: string): LessonBefore | undefined {
  const lesson = itemsOf(course).find(({ course: item }) => item.id === itemId);
  if (!lesson) {
    return undefined;
  }
  const { id, title, forOthers } = lesson.course;
  if (forOthers && !lesson.attempt) {
    return { id, title, alternatives: [], condition: 'Opens for some people' };
  }
  const opensAt = dayOf(lesson.course);
  return opensAt ? { id, title, alternatives: [], opensAt } : undefined;
}

/** The lesson that one of a course has to wait for, if it has to. */
export function opensAfter(course: MockEnrolment, itemId: string): LessonBefore | undefined {
  const closed = closedItself(course, itemId);
  if (closed) {
    return closed;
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
      condition:
        'you finish "' +
        before.title +
        '" and ' +
        (rule.condition ?? 'you finish "' + rule.title + '"'),
      alternatives: [before.id, rule.id],
    };
  }
  return before;
}
/** What the author of the lesson asks for. Who began it keeps it open. */
function authorRule(course: MockEnrolment, itemId: string): LessonBefore | undefined {
  const lessons = itemsOf(course);
  const own = lessons.find(({ course: item }) => item.id === itemId);
  const asked = own?.attempt || own?.completedAt ? undefined : own?.course.waitsFor;
  const before = lessons.find(({ course: item }) => item.id === asked?.id);
  if (!asked || !before) {
    return undefined;
  }
  const { id, title } = before.course;
  if (asked.percent !== undefined) {
    const condition = `you score at least ${asked.percent}% in "${title}"`;
    return { id, title, condition, alternatives: [id] };
  }
  return before.completedAt ? undefined : { id, title, alternatives: [id] };
}
function packageRule(course: MockEnrolment, itemId: string): LessonBefore | undefined {
  const asked = authorRule(course, itemId);
  if (asked) {
    return asked;
  }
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
