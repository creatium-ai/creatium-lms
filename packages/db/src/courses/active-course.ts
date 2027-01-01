import { and, eq, isNull, or, sql } from 'drizzle-orm';
import * as schema from '../schema.js';
import { type Database } from '../sign-in.js';
import { stillOpen } from './access.js';
import { onlyMarked } from './mark-read.js';
import { itemCounts, visibleTo, type Learner } from './my-course.js';
import { renewing } from './renewing.js';

const { activeCourses, courses, enrolments } = schema;

/** The courses a person can open. For a read of `enrolments` with `courses`. */
export const openTo = (learner: Learner) =>
  and(visibleTo(learner), courses.published, stillOpen(sql`${enrolments}`));

// A finished course that got a new lesson has something to do in it again. One that was only marked
// as completed has not. One that is taken again to renew the certificate always has.
const isUnfinished = or(
  isNull(enrolments.completedAt),
  renewing,
  sql`(${itemCounts} ->> 'completed')::int < (${itemCounts} ->> 'total')::int and not ${onlyMarked}`,
);

/** The course the person picked, or null when they picked none that they still have to do. */
export async function findActiveCourse(db: Database, learner: Learner): Promise<string | null> {
  const [found] = await db
    .select({ courseId: activeCourses.courseId })
    .from(activeCourses)
    .innerJoin(
      enrolments,
      and(
        eq(enrolments.userId, activeCourses.userId),
        eq(enrolments.courseId, activeCourses.courseId),
      ),
    )
    .innerJoin(courses, eq(courses.id, enrolments.courseId))
    .where(and(eq(activeCourses.userId, learner.userId), openTo(learner), isUnfinished));
  return found?.courseId ?? null;
}

/**
 * Keeps this course as the active one. False when it is not one the person can open: then nothing
 * changes. One statement, so nobody can lose the course between the look and the write.
 */
export async function pickActiveCourse(
  db: Database,
  { courseId, ...learner }: Learner & { courseId: string },
): Promise<boolean> {
  const mine = db
    .select({
      userId: enrolments.userId,
      organisationId: enrolments.organisationId,
      courseId: enrolments.courseId,
      updatedAt: sql<Date>`now()`.as('updated_at'),
    })
    .from(enrolments)
    .innerJoin(courses, eq(courses.id, enrolments.courseId))
    .where(and(openTo(learner), eq(courses.id, courseId)));
  const kept = await db
    .insert(activeCourses)
    .select(mine)
    .onConflictDoUpdate({
      target: activeCourses.userId,
      set: { courseId: sql`excluded.course_id`, updatedAt: sql`excluded.updated_at` },
    })
    .returning({ courseId: activeCourses.courseId });
  return kept.length > 0;
}
