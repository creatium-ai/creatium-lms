import { and, eq, isNull } from 'drizzle-orm';
import { type AuditActor, recordAudit, type Transaction } from '../audit.js';
import { duePassed } from '../learning-paths/assignments.js';
import { enrolments } from '../schema.js';
import { type Database } from '../sign-in.js';
import {
  enrol,
  type EnrolmentRow,
  type EnrolResult,
  removeEnrolment,
  type RemovalResult,
} from './enrolments.js';

/** What the caller asks for. The organisation is the actor's own. */
export interface ByHand {
  courseId: string;
  userId: string;
}

type Enrolled = Extract<EnrolResult, { status: 'enrolled' }>;

const hasPassed = (tx: Transaction, dueAt: Date | null | undefined): Promise<boolean> =>
  duePassed(tx, dueAt ? { kind: 'fixed', at: dueAt.toISOString() } : { kind: 'none' });

const kindOf = (dueAt: Date | null): 'none' | 'fixed' => (dueAt === null ? 'none' : 'fixed');

async function setDue(tx: Transaction, id: string, dueAt: Date | null): Promise<EnrolmentRow> {
  const [row] = await tx.update(enrolments).set({ dueAt }).where(eq(enrolments.id, id)).returning();
  return row;
}

const recordDue = (tx: Transaction, actor: AuditActor, row: EnrolmentRow): Promise<void> =>
  recordAudit(tx, actor, {
    action: 'enrolment.due_changed',
    targetId: row.userId,
    details: { courseId: row.courseId, due: kindOf(row.dueAt) },
  });

/** Gives the due date asked for to an enrolment that stands by hand, and records what was done. */
async function settle(
  tx: Transaction,
  actor: AuditActor,
  { enrolment: given, changed }: Enrolled,
  dueAt: Date | null | undefined,
): Promise<Enrolled> {
  const isNewDue = dueAt !== undefined && dueAt?.getTime() !== given.dueAt?.getTime();
  const enrolment = isNewDue ? await setDue(tx, given.id, dueAt) : given;
  if (changed) {
    const { courseId, userId } = enrolment;
    const details = { courseId, ...(enrolment.dueAt ? { due: kindOf(enrolment.dueAt) } : {}) };
    await recordAudit(tx, actor, { action: 'enrolment.added', targetId: userId, details });
  } else if (isNewDue) {
    await recordDue(tx, actor, enrolment);
  }
  return { status: 'enrolled', enrolment, changed: changed || isNewDue };
}

/**
 * Enrols one person and keeps a record of who did it, unless they were enrolled by hand before.
 * Without `dueAt` the due date they have stays; null takes it away.
 */
export const enrolByHand = (
  db: Database,
  actor: AuditActor,
  { courseId, userId, dueAt }: ByHand & { dueAt?: Date | null },
): Promise<EnrolResult | { status: 'due_passed' }> =>
  db.transaction(async (tx) => {
    if (await hasPassed(tx, dueAt)) {
      return { status: 'due_passed' };
    }
    const { organisationId } = actor;
    const result = await enrol(tx, { organisationId, courseId, userId });
    return result.status === 'enrolled' ? settle(tx, actor, result, dueAt) : result;
  });

/** `only_by_rule`: nobody enrolled them by hand, so the due date is that of the rule or path. */
export type OwnDueResult =
  | { status: 'changed'; enrolment: EnrolmentRow }
  | { status: 'not_enrolled' | 'only_by_rule' | 'due_passed' };

/** Another due date, or none, for one person who was enrolled by hand. */
export const changeOwnDue = (
  db: Database,
  actor: AuditActor,
  { courseId, userId, dueAt }: ByHand & { dueAt: Date | null },
): Promise<OwnDueResult> =>
  db.transaction(async (tx) => {
    if (await hasPassed(tx, dueAt)) {
      return { status: 'due_passed' };
    }
    const [current] = await tx
      .select()
      .from(enrolments)
      .where(
        and(
          eq(enrolments.courseId, courseId),
          eq(enrolments.userId, userId),
          eq(enrolments.organisationId, actor.organisationId),
          isNull(enrolments.removedAt),
        ),
      )
      .for('update');
    if (!current?.byHand) {
      return { status: current ? 'only_by_rule' : 'not_enrolled' };
    }
    if (current.dueAt?.getTime() === dueAt?.getTime()) {
      return { status: 'changed', enrolment: current };
    }
    const enrolment = await setDue(tx, current.id, dueAt);
    await recordDue(tx, actor, enrolment);
    return { status: 'changed', enrolment };
  });

/** Takes back an enrolment made by hand, and keeps a record of who did. */
export const removeByHand = (
  db: Database,
  actor: AuditActor,
  { courseId, userId }: ByHand,
): Promise<RemovalResult> =>
  db.transaction(async (tx) => {
    const { organisationId } = actor;
    const result = await removeEnrolment(tx, { organisationId, courseId, userId });
    if ('enrolment' in result && result.changed) {
      const kept = result.status === 'kept_by_rule' ? { keptBy: result.keptBy } : {};
      const details = { courseId, ...kept };
      await recordAudit(tx, actor, { action: 'enrolment.removed', targetId: userId, details });
    }
    return result;
  });
