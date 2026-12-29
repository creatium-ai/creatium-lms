import { and, eq, sql } from 'drizzle-orm';
import { recordAudit, type Transaction } from '../audit.js';
import * as schema from '../schema.js';
import { type Database } from '../sign-in.js';
import { applyPathAgain } from './apply-again.js';
import { dueColumns, dueMovedSince, dueOf, findAssignment, sameDue } from './assignment-read.js';
import { duePassed } from './assignments.js';
import { type AssignmentRecord, type DueRequest, type DueValues, type PathActor } from './types.js';

const { learningPathAssignments: a } = schema;

export interface AssignmentOfPath {
  pathId: string;
  assignmentId: string;
}

// Before the assignment's row: an apply holds this lock while it waits for the assignments it reads,
// so taking the row first could make each wait for the other.
const lockRules = (tx: Transaction, organisationId: string) =>
  tx.execute(sql`select enrolment_rules_lock(${organisationId})`);

const ofPath = (organisationId: string, { pathId, assignmentId }: AssignmentOfPath) =>
  and(eq(a.id, assignmentId), eq(a.pathId, pathId), eq(a.organisationId, organisationId));

/** `unchanged`: the due date was that one already. */
export type RedateResult =
  | { status: 'changed'; assignment: AssignmentRecord; unchanged?: true }
  | { status: 'not_found' | 'due_passed' | 'due_moved' };

/** Whether it changed anything. The same date again still finds people an apply had missed. */
async function redate(
  tx: Transaction,
  current: typeof a.$inferSelect,
  due: DueValues,
): Promise<boolean> {
  if (sameDue(dueOf(current), due)) {
    return applyPathAgain(tx, current.organisationId, current.pathId);
  }
  await tx.update(a).set(dueColumns(due)).where(eq(a.id, current.id));
  return true;
}

/** A new due date for everyone the assignment covers; the update fires the apply that redates. */
export function changeAssignmentDue(
  db: Database,
  actor: PathActor,
  change: AssignmentOfPath & DueRequest,
): Promise<RedateResult> {
  return db.transaction(async (tx) => {
    if (await duePassed(tx, change.due)) {
      return { status: 'due_passed' };
    }
    await lockRules(tx, actor.organisationId);
    const [current] = await tx
      .select()
      .from(a)
      .where(ofPath(actor.organisationId, change))
      .for('update');
    if (!current || dueMovedSince(current, change)) {
      return { status: current ? 'due_moved' : 'not_found' };
    }
    if (await redate(tx, current, change.due)) {
      const details = { assignmentId: current.id, kind: current.kind, due: change.due.kind };
      await recordAudit(tx, actor, {
        action: 'learning_path.assignment_changed',
        targetId: change.pathId,
        details,
      });
    }
    const assignment = await findAssignment(tx, actor.organisationId, current.id);
    return {
      status: 'changed',
      assignment: assignment as AssignmentRecord,
      ...(sameDue(dueOf(current), change.due) && { unchanged: true }),
    };
  });
}

/** Takes the path from those only this assignment gave it to; what they did stays recorded. */
export function deleteAssignment(
  db: Database,
  actor: PathActor,
  target: AssignmentOfPath & { dueWas?: DueValues },
): Promise<'deleted' | 'not_found' | 'due_moved'> {
  return db.transaction(async (tx) => {
    await lockRules(tx, actor.organisationId);
    const where = ofPath(actor.organisationId, target);
    if (target.dueWas !== undefined) {
      const [current] = await tx.select().from(a).where(where).for('update');
      if (!current || !sameDue(dueOf(current), target.dueWas)) {
        return current ? 'due_moved' : 'not_found';
      }
    }
    const [gone] = await tx
      .delete(a)
      .where(where)
      .returning({ id: a.id, kind: a.kind, dueAt: a.dueAt, dueDays: a.dueDays });
    if (!gone) {
      return 'not_found';
    }
    const due = dueOf(gone).kind;
    await recordAudit(tx, actor, {
      action: 'learning_path.unassigned',
      targetId: target.pathId,
      details: { assignmentId: gone.id, kind: gone.kind, due },
    });
    return 'deleted';
  });
}
