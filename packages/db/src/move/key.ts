import { and, eq, sql, type SQL } from 'drizzle-orm';
import { companyMoves as moves, organisations } from '../schema.js';
import { type Database } from '../sign-in.js';
import { goingOn } from './move-out.js';

/** What a new LMS shows, and how long a key works: so many hours for the copy, from the pause. */
export interface MoveKey {
  keyHash: string;
  pauseHours: number;
}

/**
 * Whether a new LMS took too long. It has the same time twice: from the code to the pause, and
 * from the pause to the end. The database's clock decides, so every API server says the same.
 */
export const tookTooLong = (pauseHours: number): SQL =>
  sql`coalesce(${moves.pausedAt}, ${moves.connectedAt})
    <= clock_timestamp() - make_interval(hours => ${pauseHours}::int)`;

/** Only once the code was used: before that there is no key. */
export const byKey = (keyHash: string) => and(eq(moves.keyHash, keyHash), goingOn);

/** The same, while the key still works. It stops by itself, also before the move is ended. */
export const byWorkingKey = ({ keyHash, pauseHours }: MoveKey) =>
  and(byKey(keyHash), sql`not (${tookTooLong(pauseHours)})`);

/** The one company a key is for, and whether the move has it paused right now. */
export async function companyOfKey(
  db: Database,
  key: MoveKey,
): Promise<{ organisationId: string; paused: boolean } | undefined> {
  const [found] = await db
    .select({
      organisationId: moves.organisationId,
      paused: sql<boolean>`coalesce(${organisations.closedAt} = ${moves.pausedAt}, false)`,
    })
    .from(moves)
    .innerJoin(organisations, eq(organisations.id, moves.organisationId))
    .where(byWorkingKey(key));
  return found;
}
