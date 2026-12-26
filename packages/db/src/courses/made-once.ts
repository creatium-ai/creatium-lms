import { and, eq } from 'drizzle-orm';
import { type Transaction } from '../audit.js';
import { auditEvents, courses } from '../schema.js';
import { type Database } from '../sign-in.js';
import { type CourseRow } from './content-values.js';

/**
 * The course that has this id already, for a call that is asked again after its answer was lost.
 * `deleted`: it was made, and is gone since. Undefined when there never was one.
 */
export async function madeBefore(
  db: Database | Transaction,
  organisationId: string,
  id: string,
): Promise<CourseRow | 'deleted' | undefined> {
  const [course] = await db
    .select()
    .from(courses)
    .where(and(eq(courses.id, id), eq(courses.organisationId, organisationId)));
  if (course) {
    return course;
  }
  // The record of its making outlives a course. The kind of target is what the index needs.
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
  return record ? 'deleted' : undefined;
}
