import { and, eq, sql } from 'drizzle-orm';
import { companyMoves as moves, organisations } from '../schema.js';
import { type Database } from '../sign-in.js';
import { goingOn } from './move-out.js';

/** Only once the code was used: before that there is no key. */
export const byKey = (keyHash: string) => and(eq(moves.keyHash, keyHash), goingOn);

/** The one company a key is for, and whether the move has it paused right now. */
export async function companyOfKey(
  db: Database,
  keyHash: string,
): Promise<{ organisationId: string; paused: boolean } | undefined> {
  const [found] = await db
    .select({
      organisationId: moves.organisationId,
      paused: sql<boolean>`coalesce(${organisations.closedAt} = ${moves.pausedAt}, false)`,
    })
    .from(moves)
    .innerJoin(organisations, eq(organisations.id, moves.organisationId))
    .where(byKey(keyHash));
  return found;
}
