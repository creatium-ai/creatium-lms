import { and, eq } from 'drizzle-orm';
import { type Transaction } from '../audit.js';
import { auditEvents, courses } from '../schema.js';
import { type Database } from '../sign-in.js';
import { type CourseRow } from './content-values.js';
import { notDeleted } from './not-deleted.js';

/**
 * The course that has this id already, for a call that is asked again after its answer was lost.
 * `deleted`: it was made, and somebody deleted it since, whether it can still come back or not.
 * Undefined when there never was one.
 */
export async function madeBefore(
  db: Database | Transaction,
  organisationId: string,
  id: string,
): Promise<CourseRow | 'deleted' | undefined> {
  // First the record, which outlives a course: read after it, a course that is saved between the two
  // would pass for a deleted one. The kind of target is what the index needs.
  const [record] = await db
    .select({ id: auditEvents.id })
    .from(auditEvents)
    .where(
      and(
        eq(auditEvents.organisationId, organisationId),
        eq(auditEvents.targetType, 'course'),
        eq(auditEvents.targetId, id),
      ),
    )
    .limit(1);
  const [course] = await db
    .select()
    .from(courses)
    .where(and(eq(courses.id, id), eq(courses.organisationId, organisationId), notDeleted));
  return course ?? (record ? 'deleted' : undefined);
}
