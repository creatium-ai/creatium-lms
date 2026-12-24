import { and, eq, isNotNull, isNull, sql } from 'drizzle-orm';
import { recordAudit, type Transaction } from '../audit.js';
import { type PeopleActor } from '../people/types.js';
import { companyMoves as moves, organisations } from '../schema.js';

export type Move = typeof moves.$inferSelect;
type MoveAction =
  'move_code_made' | 'move_connected' | 'move_paused' | 'move_finished' | 'move_canceled';

/** Not canceled. A finished one stays the company's move, so nobody can start another. */
export const current = isNull(moves.canceledAt);

/** Can still be canceled. After the end people work in the new LMS, and never in both. */
export const goingOn = and(current, isNull(moves.finishedAt));

/** Everything a move does is on record under the admin who made its code. */
export const recordMove = (
  tx: Transaction,
  actor: PeopleActor,
  action: MoveAction,
): Promise<void> =>
  recordAudit(tx, actor, {
    action: `organisation.${action}`,
    targetId: actor.organisationId,
    details: {},
  });

/** Ends the move, and opens the company again if it was this move that closed it. */
export async function endMove(tx: Transaction, move: Move): Promise<void> {
  await tx
    .update(moves)
    .set({ canceledAt: sql`clock_timestamp()` })
    .where(eq(moves.id, move.id));
  await tx
    .update(organisations)
    .set({ closedAt: null })
    .where(
      and(
        eq(organisations.id, move.organisationId),
        // In the database: a date here has no microseconds, so it would never be the same.
        sql`${organisations.closedAt} = (select paused_at from company_moves where id = ${move.id})`,
      ),
    );
}

/** Whether a move that is still going on has closed the company. The caller holds the company. */
export async function isPausedForMove(tx: Transaction, organisationId: string): Promise<boolean> {
  const paused = and(eq(moves.organisationId, organisationId), goingOn, isNotNull(moves.pausedAt));
  return (await tx.$count(moves, paused)) > 0;
}

/** Holds the company before its move, like everywhere else, whether it is open or not. */
export async function holdCompany(tx: Transaction, organisationId: string): Promise<void> {
  await tx
    .select({ id: organisations.id })
    .from(organisations)
    .where(eq(organisations.id, organisationId))
    .for('no key update');
}

/** For a move that no person of the company ended. */
export const recordMoveGivenUp = (tx: Transaction, organisationId: string): Promise<void> =>
  recordAudit(
    tx,
    { organisationId, id: null, requestId: null },
    { action: 'organisation.move_canceled', targetId: organisationId, details: {} },
  );

/**
 * Ends the move for the operator, who decides about the company themselves. Only they can open a
 * company again whose move was finished. True: it was, so people may work in the new LMS.
 */
export async function giveUpMove(tx: Transaction, organisationId: string): Promise<boolean> {
  const ended = await tx
    .update(moves)
    .set({ canceledAt: sql`clock_timestamp()` })
    .where(and(eq(moves.organisationId, organisationId), current))
    .returning({ finishedAt: moves.finishedAt });
  if (ended.length > 0) {
    await recordMoveGivenUp(tx, organisationId);
  }
  return ended.some(({ finishedAt }) => finishedAt !== null);
}
