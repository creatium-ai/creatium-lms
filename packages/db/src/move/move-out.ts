import { and, eq, isNull, sql } from 'drizzle-orm';
import { recordAudit, type Transaction } from '../audit.js';
import { type PeopleActor } from '../people/types.js';
import { companyMoves as moves, organisations } from '../schema.js';

export type Move = typeof moves.$inferSelect;
type MoveAction = 'move_code_made' | 'move_connected' | 'move_paused' | 'move_canceled';

export const goingOn = isNull(moves.canceledAt);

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
