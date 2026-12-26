import { and, eq, isNull } from 'drizzle-orm';
import { type AuditActor, recordAudit, type Transaction } from '../audit.js';
import { enrolments } from '../schema.js';
import { type Database } from '../sign-in.js';
import { type EndChange, type EndRefusal, hasPassed, nextDays, sameInstant } from './access-end.js';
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

/** The dates the caller names. What is left out stays as it is. */
export interface AskedDays {
  dueAt?: Date | null;
  end?: EndChange;
}

const kindOf = (dueAt: Date | null): 'none' | 'fixed' => (dueAt === null ? 'none' : 'fixed');
const dayOf = (at: Date | null): string => at?.toISOString().slice(0, 10) ?? 'none';

const recordDue = (tx: Transaction, actor: AuditActor, row: EnrolmentRow): Promise<void> =>
  recordAudit(tx, actor, {
    action: 'enrolment.due_changed',
    targetId: row.userId,
    details: { courseId: row.courseId, due: kindOf(row.dueAt) },
  });

const recordEnd = (
  tx: Transaction,
  actor: AuditActor,
  row: EnrolmentRow,
  from: Date | null,
): Promise<void> =>
  recordAudit(tx, actor, {
    action: 'enrolment.end_changed',
    targetId: row.userId,
    details: { courseId: row.courseId, from: dayOf(from), to: dayOf(row.endsAt) },
  });

/** Writes the dates asked for to a held enrolment and records an end that moved. */
async function setDays(
  tx: Transaction,
  actor: AuditActor,
  current: EnrolmentRow,
  asked: AskedDays,
) {
  const next = await nextDays(tx, current, asked);
  if (typeof next === 'string') {
    return next;
  }
  const movesDue = !sameInstant(next.dueAt, current.dueAt);
  const movesEnd = !sameInstant(next.endsAt, current.endsAt);
  if (!movesDue && !movesEnd) {
    return { enrolment: current, movesDue, movesEnd };
  }
  const [enrolment] = await tx
    .update(enrolments)
    .set(next)
    .where(eq(enrolments.id, current.id))
    .returning();
  if (movesEnd) {
    await recordEnd(tx, actor, enrolment, current.endsAt);
  }
  return { enrolment, movesDue, movesEnd };
}

/** Ends a transaction that already enrolled someone, who may not have the dates asked for. */
class Refused extends Error {
  constructor(readonly status: EndRefusal) {
    super(status);
  }
}

function refused(error: unknown): { status: EndRefusal } {
  if (error instanceof Refused) {
    return { status: error.status };
  }
  throw error;
}

/** Gives the dates asked for to an enrolment that stands by hand, and records what was done. */
async function settle(
  tx: Transaction,
  actor: AuditActor,
  { enrolment: given, changed }: Enrolled,
  asked: AskedDays,
): Promise<Enrolled> {
  const set = await setDays(tx, actor, given, asked);
  if (typeof set === 'string') {
    throw new Refused(set);
  }
  const { enrolment, movesDue, movesEnd } = set;
  if (changed) {
    const { courseId, userId } = enrolment;
    const details = { courseId, ...(enrolment.dueAt ? { due: kindOf(enrolment.dueAt) } : {}) };
    await recordAudit(tx, actor, { action: 'enrolment.added', targetId: userId, details });
  } else if (movesDue) {
    await recordDue(tx, actor, enrolment);
  }
  return { status: 'enrolled', enrolment, changed: changed || movesDue || movesEnd };
}

/**
 * Enrols one person and keeps a record of who did it, unless they were enrolled by hand before.
 * A date left out stays as it is; null takes it away.
 */
export const enrolByHand = (
  db: Database,
  actor: AuditActor,
  { courseId, userId, ...asked }: ByHand & AskedDays,
): Promise<EnrolResult | { status: 'due_passed' | EndRefusal }> =>
  db
    .transaction(async (tx) => {
      if (await hasPassed(tx, asked.dueAt)) {
        return { status: 'due_passed' as const };
      }
      const { organisationId } = actor;
      const result = await enrol(tx, { organisationId, courseId, userId });
      return result.status === 'enrolled' ? settle(tx, actor, result, asked) : result;
    })
    .catch(refused);

/** `only_by_rule`: nobody enrolled them by hand, so the due date is that of the rule or path. */
export type ChangeResult =
  | { status: 'changed'; enrolment: EnrolmentRow }
  | { status: 'not_enrolled' | 'only_by_rule' | 'due_passed' | EndRefusal };

const standing = (tx: Transaction, actor: AuditActor, { courseId, userId }: ByHand) =>
  tx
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

/**
 * Other dates, or none, for one person. A due date of their own is for someone enrolled by hand;
 * a day access ends is for anyone enrolled.
 */
export const changeByHand = (
  db: Database,
  actor: AuditActor,
  { courseId, userId, ...asked }: ByHand & AskedDays,
): Promise<ChangeResult> =>
  db.transaction(async (tx) => {
    if (await hasPassed(tx, asked.dueAt)) {
      return { status: 'due_passed' };
    }
    const [current] = await standing(tx, actor, { courseId, userId });
    if (!current || (asked.dueAt !== undefined && !current.byHand)) {
      return { status: current ? 'only_by_rule' : 'not_enrolled' };
    }
    const set = await setDays(tx, actor, current, asked);
    if (typeof set === 'string') {
      return { status: set };
    }
    if (set.movesDue) {
      await recordDue(tx, actor, set.enrolment);
    }
    return { status: 'changed', enrolment: set.enrolment };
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
