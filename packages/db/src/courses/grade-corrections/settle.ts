import { and, eq } from 'drizzle-orm';
import { type Transaction } from '../../audit.js';
import { courses } from '../../schema.js';
import { type LearningEvent } from '../events.js';
import { addUpEnrolment } from '../items/total.js';
import { notDeleted } from '../not-deleted.js';

/** Somebody whose score was corrected. */
export interface Corrected {
  enrolmentId: string;
  userId: string;
}

/**
 * The grade is looked at again: with the new score it may reach the pass grade, and then the course
 * is completed. Publishing a draft does this for everyone. A completion is never taken back.
 */
export async function settle(
  tx: Transaction,
  { organisationId, courseId }: { organisationId: string; courseId: string },
  people: readonly Corrected[],
): Promise<LearningEvent[]> {
  const [course] = await tx
    .select({ published: courses.published })
    .from(courses)
    .where(and(eq(courses.id, courseId), eq(courses.organisationId, organisationId), notDeleted));
  const events: LearningEvent[] = [];
  for (const { enrolmentId, userId } of course?.published ? people : []) {
    const attemptId = await addUpEnrolment(tx, enrolmentId);
    if (attemptId !== undefined) {
      events.push({ type: 'course_completed', organisationId, userId, courseId, attemptId });
    }
  }
  return events;
}
