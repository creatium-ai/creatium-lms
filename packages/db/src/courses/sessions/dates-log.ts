import { type AuditActor, recordAudit, type Transaction } from '../../audit.js';

/** Writes down what an author did with a date of a course. */
export const recordDate = (
  tx: Transaction,
  actor: AuditActor,
  what: 'added' | 'changed' | 'canceled',
  { courseId, itemId, startsAt }: { courseId: string; itemId: string; startsAt: Date },
) =>
  recordAudit(tx, actor, {
    action: `course.session_date_${what}`,
    targetId: courseId,
    details: { itemId, startsAt: startsAt.toISOString() },
  });
