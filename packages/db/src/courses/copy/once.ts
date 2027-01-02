import { type AuditActor, type Transaction } from '../../audit.js';
import { type CourseRow } from '../content-values.js';
import { madeBefore as courseMadeBefore } from '../made-once.js';
import { inSmallLetters, sameId } from '../../same-id.js';

/**
 * The id the copy of one press has: the same person asking again for the same course with the same
 * key names the same copy. The company and the person are part of it, so a key sent by anybody
 * else finds nothing. A copy for new people is another one than a plain copy.
 */
export const copyIdOf = (
  actor: AuditActor,
  courseId: string,
  key: string,
  forNewPeople = false,
): string => {
  const sent = [courseId, key].map(inSmallLetters).concat(forNewPeople ? 'new-people' : []);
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
  const copy = await courseMadeBefore(tx, organisationId, id);
  if (copy === undefined || copy === 'deleted') {
    return copy && 'copy_deleted';
  }
  return { course: copy, isNew: false };
}
