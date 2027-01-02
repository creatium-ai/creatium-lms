import { and, eq } from 'drizzle-orm';
import { attempts, enrolments } from '../schema.js';
import { type Database } from '../sign-in.js';
import { type AttemptOwner } from './progress.js';

/** Whether this is the person's own attempt at this course, or at a lesson of it. */
export async function isAttemptInCourse(
  db: Database,
  { organisationId, userId, attemptId }: AttemptOwner,
  courseId: string,
): Promise<boolean> {
  const [found] = await db
    .select({ id: attempts.id })
    .from(attempts)
    .innerJoin(enrolments, eq(enrolments.id, attempts.enrolmentId))
    .where(
      and(
        eq(attempts.id, attemptId),
        eq(attempts.organisationId, organisationId),
        eq(enrolments.userId, userId),
        eq(enrolments.courseId, courseId),
      ),
    );
  return found !== undefined;
}
