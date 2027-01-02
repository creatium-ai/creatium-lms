import { and, eq } from 'drizzle-orm';
import { type Transaction } from '../audit.js';
import { notDeleted } from '../courses/not-deleted.js';
import { badgeGoals, courses, learningPaths } from '../schema.js';
import { type BadgeGoal } from './types.js';

export const isSameGoal = (one: BadgeGoal, other: BadgeGoal): boolean =>
  one.kind === 'hand' || other.kind === 'hand'
    ? one.kind === other.kind
    : one.kind === other.kind && one.id === other.id;

/** Whether the company has this course or path. An admin alone needs neither. */
export async function hasGoal(
  tx: Transaction,
  organisationId: string,
  goal: BadgeGoal,
): Promise<boolean> {
  if (goal.kind === 'hand') {
    return true;
  }
  const found =
    goal.kind === 'course'
      ? await tx
          .select({ id: courses.id })
          .from(courses)
          .where(
            and(eq(courses.id, goal.id), eq(courses.organisationId, organisationId), notDeleted),
          )
      : await tx
          .select({ id: learningPaths.id })
          .from(learningPaths)
          .where(
            and(eq(learningPaths.id, goal.id), eq(learningPaths.organisationId, organisationId)),
          );
  return found.length > 0;
}

interface Of {
  organisationId: string;
  badgeId: string;
}

/** From now on. Whoever finished it before has no badge by it. */
export async function setGoal(
  tx: Transaction,
  { organisationId, badgeId }: Of,
  goal: BadgeGoal,
): Promise<void> {
  await tx
    .delete(badgeGoals)
    .where(and(eq(badgeGoals.badgeId, badgeId), eq(badgeGoals.organisationId, organisationId)));
  if (goal.kind !== 'hand') {
    const place = goal.kind === 'course' ? { courseId: goal.id } : { pathId: goal.id };
    await tx.insert(badgeGoals).values({ badgeId, organisationId, ...place });
  }
}
