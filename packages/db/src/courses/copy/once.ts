import { and, eq } from 'drizzle-orm';
import { type AuditActor, type Transaction } from '../../audit.js';
import { auditEvents, courses } from '../../schema.js';
import { type CourseRow } from '../content-values.js';
import { sameId } from '../sample.js';

/**
 * The id the copy of one press has: the same person asking again for the same course with the same
 * key names the same copy. The company and the person are part of it, so a key sent by anybody
 * else finds nothing.
 */
export const copyIdOf = (actor: AuditActor, courseId: string, key: string): string =>
  sameId('course-copy', actor.organisationId, actor.id ?? '', courseId, key);

/** `isNew` is false when the copy was there already: a retry, which records and logs nothing. */
export type CopyResult = { course: CourseRow; isNew: boolean } | 'copy_deleted' | undefined;

/** The copy that has this id already, or that it was made and is gone. Undefined before that. */
export async function madeBefore(
  tx: Transaction,
  { organisationId }: AuditActor,
  id: string,
): Promise<CopyResult> {
  const [copy] = await tx
    .select()
    .from(courses)
    .where(and(eq(courses.id, id), eq(courses.organisationId, organisationId)));
  if (copy) {
    return { course: copy, isNew: false };
  }
  // The record of its making outlives a course. The kind of target is what the index needs.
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
  return record ? 'copy_deleted' : undefined;
}
