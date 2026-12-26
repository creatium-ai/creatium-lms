import { and, asc, eq, isNull } from 'drizzle-orm';
import { type Transaction } from '../../audit.js';
import * as schema from '../../schema.js';
import { type LaunchRequest } from '../launch.js';
import { type MyCourse } from '../my-course.js';

const { attempts, courseItems, courseModules, enrolments } = schema;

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

export type LessonBefore = Pick<LessonInOrder, 'id' | 'title'>;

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
  { courseId, userId }: LaunchRequest,
): Promise<LessonInOrder[]> {
  const rows = await tx
    .select({ id: courseItems.id, title: courseItems.title, attempt: attempts })
    .from(courseItems)
    .innerJoin(courseModules, eq(courseModules.id, courseItems.moduleId))
    .leftJoin(
      enrolments,
      and(eq(enrolments.courseId, courseItems.courseId), eq(enrolments.userId, userId)),
    )
    .leftJoin(
      attempts,
      and(eq(attempts.enrolmentId, enrolments.id), eq(attempts.itemId, courseItems.id)),
    )
    .where(and(eq(courseItems.courseId, courseId), isNull(courseItems.removedAt)))
    .orderBy(asc(courseModules.position), asc(courseItems.position));
  return rows.map(({ attempt, ...lesson }) => ({ ...lesson, state: stateOf(attempt) }));
}

/**
 * Whether the person has to complete another lesson first. The caller holds the course, so the
 * order stays as it is, and what was completed once stays so: a lesson found open is open.
 */
export async function opensLater(
  tx: Transaction,
  request: LaunchRequest & { itemId: string },
): Promise<boolean> {
  return opensAfterIn(await lessonsOf(tx, request)).has(request.itemId);
}
