import { and, eq } from 'drizzle-orm';
import { type AuditActor, type Transaction } from '../../audit.js';
import { auditEvents, courses } from '../../schema.js';
import { type CourseRow } from '../content-values.js';
import { notDeleted } from '../not-deleted.js';
import { inSmallLetters, sameId } from '../sample.js';

/**
 * The id the copy of one press has: the same person asking again for the same course with the same
 * key names the same copy. The company and the person are part of it, so a key sent by anybody
 * else finds nothing.
 */
export const copyIdOf = (actor: AuditActor, courseId: string, key: string): string => {
  const sent = [courseId, key].map(inSmallLetters);
  return sameId('course-copy', actor.organisationId, actor.id ?? '', ...sent);
};

/** `isNew` is false when the copy was there already: a retry, which records and logs nothing. */
export type CopyResult = { course: CourseRow; isNew: boolean } | 'copy_deleted' | undefined;

/**
 * The copy that has this id already, or that it was made and has been deleted, whether or not it can
 * still be restored. Undefined before it was made.
 */
export async function madeBefore(
  tx: Transaction,
  { organisationId }: AuditActor,
  id: string,
): Promise<CopyResult> {
  // The record first: it is committed with the copy, so a record without a course below is a
  // deleted copy, not one that ended between the two reads.
  // It outlives a course. The kind of target is what the index needs.
  const [record] = await tx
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
  const [copy] = await tx
    .select()
    .from(courses)
    .where(and(eq(courses.id, id), eq(courses.organisationId, organisationId), notDeleted));
  if (copy) {
    return { course: copy, isNew: false };
  }
  return record ? 'copy_deleted' : undefined;
}
