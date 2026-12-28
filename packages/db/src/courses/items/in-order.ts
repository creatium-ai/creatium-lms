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

const { attempts, courseItems, courseModules, enrolments, scormPackages, scormAttempts } = schema;

export type LearnerState = MyCourse['state'];

export const stateOf = (
  attempt: Pick<typeof attempts.$inferSelect, 'completedAt'> | null,
): LearnerState => {
  if (attempt?.completedAt) {
    return 'completed';
  }
  return attempt ? 'in_progress' : 'not_started';
};

/** A lesson of a course as the order sees it. */
export interface LessonInOrder {
  id: string;
  title: string;
  state: LearnerState;
}

export type LessonBefore = Pick<LessonInOrder, 'id' | 'title'> & {
  condition?: string;
  alternatives?: string[];
};

/**
 * What each lesson that cannot be opened yet opens after: the last one before it that is still to
 * be completed. What was started or completed stays open, so the first one left to do always is.
 */
export function opensAfterIn(lessons: readonly LessonInOrder[]): Map<string, LessonBefore> {
  const waiting = new Map<string, LessonBefore>();
  let toDo: LessonBefore | undefined;
  for (const { id, title, state } of lessons) {
    if (toDo && state === 'not_started') {
      waiting.set(id, toDo);
    }
    if (state !== 'completed') {
      toDo = { id, title };
    }
  }
  return waiting;
}

/** How far one person is in each lesson of a course, in order. */
async function lessonsOf(
  tx: Transaction,
  { courseId, userId, organisationId }: LaunchRequest,
): Promise<OrderedLesson[]> {
  const rows = await tx
    .select({ id: courseItems.id, title: courseItems.title, attempt: attempts, ...orderColumns })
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
        isNull(courseItems.removedAt),
      ),
    )
    .orderBy(asc(courseModules.position), asc(courseItems.position));
  return rows.map(({ attempt, ...lesson }) => ({ ...lesson, state: stateOf(attempt) }));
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
export function waitingIn(lessons: OrderedLesson[], inOrder: boolean) {
  const waiting = applyOrders(lessons, new Map());
  if (!inOrder) {
    return waiting;
  }
  const course = opensAfterIn(lessons);
  // A reverse prerequisite must not leave the learner with no way to start.
  const canContinue = lessons.some(
    ({ id, state }) => state !== 'completed' && !course.has(id) && !waiting.has(id),
  );
  if (!canContinue) {
    return waiting;
  }
  for (const [id, before] of course) {
    const rule = waiting.get(id);
    if (!rule) {
      waiting.set(id, before);
    } else if (rule.alternatives?.length) {
      waiting.set(id, {
        ...before,
        condition: 'you finish "' + before.title + '" and ' + rule.condition,
        alternatives: [before.id, ...rule.alternatives],
      });
    }
  }
  return waiting;
}
