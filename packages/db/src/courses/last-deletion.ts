import { and, desc, eq } from 'drizzle-orm';
import { type Transaction } from '../audit.js';
import { auditEvents } from '../schema.js';
import { type Database } from '../sign-in.js';

interface OneCourse {
  organisationId: string;
  courseId: string;
}

/** The record of when a course was deleted last. It is written together with the deletion. */
export async function lastDeletion(
  db: Database | Transaction,
  { organisationId, courseId }: OneCourse,
) {
  const [event] = await db
    .select({ id: auditEvents.id, details: auditEvents.details })
    .from(auditEvents)
    .where(
      and(
        eq(auditEvents.organisationId, organisationId),
        eq(auditEvents.targetType, 'course'),
        eq(auditEvents.targetId, courseId),
        eq(auditEvents.action, 'course.deleted'),
      ),
    )
    .orderBy(desc(auditEvents.createdAt))
    .limit(1);
  return event;
}

/** For work on a course that takes minutes. To ask before it starts. */
export const lastDeletionOf = async (db: Database, course: OneCourse): Promise<string | null> =>
  (await lastDeletion(db, course))?.id ?? null;

export interface DeletionSeen extends OneCourse {
  /** What `lastDeletionOf` gave. Left out for work that is done at once. */
  deletionSeen?: string | null;
}

/**
 * Whether the course was deleted after the work began. It may be back by now, with other content,
 * which the end of that work must not replace. The caller holds the course.
 */
export async function isDeletedSince(tx: Transaction, seen: DeletionSeen): Promise<boolean> {
  if (seen.deletionSeen === undefined) {
    return false;
  }
  const last = await lastDeletion(tx, seen);
  return last !== undefined && last.id !== seen.deletionSeen;
}
