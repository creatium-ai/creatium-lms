import { and, asc, eq, isNull, sql } from 'drizzle-orm';
import { type Transaction } from '../../audit.js';
import * as schema from '../../schema.js';
import {
  applyOrders,
  currentPackage,
  ownRun,
  orderColumns,
  type OrderedLesson,
} from '../scorm/order.js';
import { stillOpen } from '../access.js';
import { type LaunchRequest } from '../launch.js';
import { type MyCourse } from '../my-course.js';
import { markedLesson } from './marked.js';
import { isShown, THE_ITEM } from './shown.js';

const { attempts, courseItems, courseModules, enrolments, scormPackages, scormAttempts } = schema;

export type LearnerState = MyCourse['state'];

/** `marked`: somebody marked the lesson as completed by hand, whatever its attempt says. */
export const stateOf = (
  attempt: Pick<typeof attempts.$inferSelect, 'completedAt'> | null,
  marked = false,
): LearnerState => {
  if (marked || attempt?.completedAt) {
    return 'completed';
  }
  return attempt ? 'in_progress' : 'not_started';
};

/** A lesson of a course as the order sees it. */
export interface LessonInOrder {
  /** Nothing waits for it because of the course order. */
  optional: boolean;
  id: string;
  title: string;
  state: LearnerState;
}

export type LessonBefore = Pick<LessonInOrder, 'id' | 'title'> & {
  condition?: string;
  alternatives?: string[];
  /** Only in a preview: sets of lessons, one of which is enough. */
  enough?: string[][];
};

/**
 * What each lesson that cannot be opened yet opens after: the last one before it that is still to
 * be completed. What was started or completed stays open, so the first one left to do always is.
 */
export function opensAfterIn(lessons: readonly LessonInOrder[]): Map<string, LessonBefore> {
  const waiting = new Map<string, LessonBefore>();
  let toDo: LessonBefore | undefined;
  for (const { id, title, state, optional } of lessons) {
    if (toDo && state === 'not_started') {
      waiting.set(id, toDo);
    }
    if (!optional && state !== 'completed') {
      toDo = { id, title };
    }
  }
  return waiting;
}

/** How far one person is in each lesson of a course they see, in order. A hidden one holds up none. */
async function lessonsOf(
  tx: Transaction,
  { courseId, userId, organisationId }: LaunchRequest,
): Promise<OrderedLesson[]> {
  const rows = await tx
    .select({
      id: courseItems.id,
      title: courseItems.title,
      optional: courseItems.optional,
      attempt: attempts,
      marked: markedLesson(enrolments.id, courseItems.id),
      ...orderColumns,
    })
    .from(courseItems)
    .innerJoin(courseModules, eq(courseModules.id, courseItems.moduleId))
    .leftJoin(
      enrolments,
      and(
        eq(enrolments.courseId, courseItems.courseId),
        eq(enrolments.userId, userId),
        isNull(enrolments.removedAt),
        stillOpen(sql`enrolments`),
      ),
    )
    .leftJoin(
      attempts,
      and(eq(attempts.enrolmentId, enrolments.id), eq(attempts.itemId, courseItems.id)),
    )
    .leftJoin(scormPackages, currentPackage)
    .leftJoin(scormAttempts, ownRun)
    .where(
      and(
        eq(courseItems.organisationId, organisationId),
        eq(courseItems.courseId, courseId),
        isShown(THE_ITEM),
      ),
    )
    .orderBy(asc(courseModules.position), asc(courseItems.position));
  return rows.map((row) => ({ ...row, state: stateOf(row.attempt, row.marked) }));
}

/** Launch holds the course attempt so the status cannot change under this check. */
export async function opensLater(
  tx: Transaction,
  request: LaunchRequest & { itemId: string },
  inOrder: boolean,
): Promise<boolean> {
  const lessons = await lessonsOf(tx, request);
  return waitingIn(lessons, inOrder).has(request.itemId);
}

const isClosed = (before: LessonBefore | undefined) => before?.alternatives?.length === 0;

/** What a lesson with a package rule waits for when the lesson before it is still to be finished. */
function bothOf(before: LessonBefore, rule: LessonBefore): LessonBefore {
  const title = '"' + before.title + '"';
  const asksToFinish = ['you pass ' + title, 'you pass or complete ' + title];
  // The rule already asks for this lesson, so it is not named twice.
  if (rule.id === before.id && asksToFinish.includes(rule.condition ?? '')) {
    return rule;
  }
  return {
    ...before,
    condition: 'you finish ' + title + ' and ' + rule.condition,
    alternatives: [...new Set([before.id, ...(rule.alternatives ?? [])])],
  };
}

/**
 * Only unfinished required lessons and their unmet package prerequisites can move the course on. A
 * failed test counts as done, but one of those lessons can still wait for it to be passed.
 */
function canContinue(
  lessons: OrderedLesson[],
  course: Map<string, LessonBefore>,
  waiting: Map<string, LessonBefore>,
): boolean {
  const required = lessons.filter(({ state, optional }) => state !== 'completed' && !optional);
  const needed = new Set(required.map(({ id }) => id));
  // Follow chains of prerequisites once, even when two lessons wait for each other.
  for (const id of needed) {
    for (const before of waiting.get(id)?.alternatives ?? []) {
      needed.add(before);
    }
  }
  return lessons.some(
    ({ id, state, status }) =>
      needed.has(id) &&
      (state !== 'completed' || status === 'failed') &&
      !course.has(id) &&
      !waiting.has(id),
  );
}

export function waitingIn(lessons: OrderedLesson[], inOrder: boolean) {
  const waiting = applyOrders(lessons, new Map());
  if (!inOrder) {
    return waiting;
  }
  // A lesson that is closed for good can never be done, so the ones after it do not wait for it.
  const course = opensAfterIn(lessons.filter(({ id }) => !isClosed(waiting.get(id))));
  // A reverse prerequisite must not leave the learner with no way to start.
  if (!canContinue(lessons, course, waiting)) {
    return waiting;
  }
  for (const [id, before] of course) {
    const rule = waiting.get(id);
    waiting.set(id, rule ? bothOf(before, rule) : before);
  }
  return waiting;
}
