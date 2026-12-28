import { sql } from 'drizzle-orm';
import { type Transaction } from '../audit.js';
import { rowsOf } from '../courses/raw.js';

/** Applies the assignments of a path as they stand, and gives whether that changed anybody. */
export async function applyPathAgain(
  tx: Transaction,
  organisationId: string,
  pathId: string,
): Promise<boolean> {
  const [{ moved }] = await rowsOf<{ moved: boolean }>(
    tx,
    sql`select added + restored + removed + redated > 0 as "moved"
      from learning_paths_apply(${organisationId}, null, ${sql.param([pathId])}::uuid[])`,
  );
  return moved;
}
