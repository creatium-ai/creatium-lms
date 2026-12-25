import { and, eq } from 'drizzle-orm';
import { companyMoves as moves } from '../schema.js';
import { type Database } from '../sign-in.js';
import { tookTooLong } from './key.js';
import { endMove, goingOn, holdCompany, recordMoveGivenUp } from './move-out.js';

const overdue = (pauseHours: number) => and(goingOn, tookTooLong(pauseHours));

/** The companies whose new LMS took too long, or is gone. */
export async function companiesWithOverdueMove(
  db: Database,
  pauseHours: number,
): Promise<string[]> {
  const found = await db
    .select({ organisationId: moves.organisationId })
    .from(moves)
    .where(overdue(pauseHours));
  return found.map(({ organisationId }) => organisationId);
}

/** Cancels the move, and opens the company again if the move had closed it. False: nothing to do. */
export function endOverdueMove(
  db: Database,
  organisationId: string,
  pauseHours: number,
): Promise<boolean> {
  return db.transaction(async (tx) => {
    await holdCompany(tx, organisationId);
    // Asked again now that it is held: another API server, or a person, may have been first.
    const [move] = await tx
      .select()
      .from(moves)
      .where(and(eq(moves.organisationId, organisationId), overdue(pauseHours)))
      .for('update');
    if (!move) {
      return false;
    }
    await endMove(tx, move);
    await recordMoveGivenUp(tx, organisationId);
    return true;
  });
}
