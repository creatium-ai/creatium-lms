import { and, eq, sql } from 'drizzle-orm';
import { type AuditActor, recordAudit, type Transaction } from '../../audit.js';
import { waitingCourseChanges } from '../../schema.js';
import { type Database } from '../../sign-in.js';
import { findWaitingChange } from './read.js';
import {
  isWaiting,
  thisChange,
  type WaitingChangeKey,
  type WaitingChangeRow,
  type WaitingState,
} from './rows.js';

type Decision = Exclude<WaitingState, 'waiting'>;

/** What became of the change: also what someone else decided first. */
export type DecideResult = { status: Decision | 'not_found' };

class DecidedMeanwhile extends Error {}

/** Comes last, after the course: whoever is second waits for the course and then finds it here. */
async function decide(
  tx: Transaction,
  actor: AuditActor,
  key: WaitingChangeKey,
  state: Decision,
): Promise<void> {
  const [row] = await tx
    .update(waitingCourseChanges)
    .set({ state, decidedBy: actor.id, decidedAt: sql`now()` })
    .where(and(thisChange(key), isWaiting))
    .returning();
  if (!(row as typeof row | undefined)) {
    throw new DecidedMeanwhile();
  }
  const { askedBy, via: assistant } = row;
  await recordAudit(tx, actor, {
    action: `course.change_${state}`,
    targetId: key.courseId,
    details: { changeId: key.id, assistant, ...(askedBy !== null && { askedBy }) },
  });
}

/** Runs `change` unless the change is decided on already, before or during it. */
async function unlessDecided(
  db: Database,
  key: WaitingChangeKey,
  state: Decision,
  change: (tx: Transaction, row: WaitingChangeRow) => Promise<void>,
): Promise<DecideResult> {
  const row = await findWaitingChange(db, key);
  if (row?.state !== 'waiting') {
    return { status: row?.state ?? 'not_found' };
  }
  try {
    await db.transaction((tx) => change(tx, row));
    return { status: state };
  } catch (fault) {
    // The one who was first may be why it was refused: then what they decided is the answer.
    const now = (await findWaitingChange(db, key))?.state ?? 'not_found';
    if (now === 'waiting') {
      throw fault;
    }
    return { status: now };
  }
}

/**
 * Applies a change with `carryOut`, which saves the course as its editor does and throws when that
 * is refused. The save and the decision stay together or neither does, so that nothing is applied
 * twice.
 */
export const applyWaitingChange = (
  db: Database,
  actor: AuditActor,
  key: WaitingChangeKey,
  carryOut: (tx: Transaction, row: WaitingChangeRow) => Promise<void>,
): Promise<DecideResult> =>
  unlessDecided(db, key, 'applied', async (tx, row) => {
    await carryOut(tx, row);
    await decide(tx, actor, key, 'applied');
  });

export const discardWaitingChange = (
  db: Database,
  actor: AuditActor,
  key: WaitingChangeKey,
): Promise<DecideResult> =>
  unlessDecided(db, key, 'discarded', (tx) => decide(tx, actor, key, 'discarded'));

/**
 * A page that was changed gives the modules a new revision and leaves the outline as it was. So the
 * change of the outline that waits fits the new one just as well.
 */
export async function keepOutlineFitting(
  tx: Transaction,
  courseId: string,
  from: number,
  to: number,
): Promise<void> {
  await tx
    .update(waitingCourseChanges)
    .set({ modulesRevision: to })
    .where(
      and(
        eq(waitingCourseChanges.courseId, courseId),
        eq(waitingCourseChanges.about, 'outline'),
        eq(waitingCourseChanges.modulesRevision, from),
        isWaiting,
      ),
    );
}
