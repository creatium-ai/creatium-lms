import { sql } from 'drizzle-orm';
import { type Transaction } from '../audit.js';

/**
 * Holds these pages until the transaction ends: whoever else writes one of them, copies it or gives
 * it to something waits, or has done it when this returns. What is read of them after this is as it
 * stays. An item that names a page only shares its key, which this lets by, so nobody has to turn
 * a lock that others share into this one. In one order, as two can ask for the same pages.
 */
export async function holdPages(tx: Transaction, pageIds: readonly string[]): Promise<void> {
  if (pageIds.length > 0) {
    await tx.execute(sql`select from lesson_pages where id = any(${sql.param(pageIds)}::uuid[])
      order by id for no key update`);
  }
}
