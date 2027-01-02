import { and, eq, isNotNull } from 'drizzle-orm';
import { type Transaction } from '../../audit.js';
import { collectionEntries } from '../../schema.js';
import { type Database } from '../../sign-in.js';
import { type AttemptState, type ChangedBy } from '../attempt-state.js';
import { saveContentResult } from '../content-result.js';
import { type CollectionForm } from './rows.js';

/** How many entries of one attempt count: those that were let in. */
export const countedOf = (db: Database, attemptId: string): Promise<number> =>
  db.$count(
    collectionEntries,
    and(eq(collectionEntries.attemptId, attemptId), isNotNull(collectionEntries.approvedAt)),
  );

/**
 * Moves the lesson on to what its entries say. It only goes up: a lesson that is done stays done
 * when an entry is removed or waits again.
 */
export async function settleAttempt(
  tx: Transaction,
  attemptId: string,
  { entriesNeeded }: CollectionForm,
  by: ChangedBy,
): Promise<AttemptState | undefined> {
  const counted = await countedOf(tx, attemptId);
  const progress = Math.min(counted / entriesNeeded, 1);
  const said = { completed: counted >= entriesNeeded, progress, totalTimeSeconds: 0 };
  return saveContentResult(tx, attemptId, said, by);
}
