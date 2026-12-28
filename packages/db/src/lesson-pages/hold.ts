import { sql } from 'drizzle-orm';
import { type Transaction } from '../audit.js';
import { rowsOf } from '../courses/raw.js';

/**
 * Holds these pages until the transaction ends: whoever else writes one of them, copies it or gives
 * it to something waits, or has done it when this returns. What is read of them after this is as it
 * stays. An item that names a page only shares its key, which this lets by, so nobody has to turn
 * a lock that others share into this one. In one order, as two can ask for the same pages.
 * Whether all are there: the sweep may have taken one that nothing named yet.
 */
export async function holdPages(tx: Transaction, pageIds: readonly string[]): Promise<boolean> {
  if (pageIds.length === 0) {
    return true;
  }
  const held = await rowsOf<{ id: string }>(
    tx,
    sql`select id::text as "id" from lesson_pages where id = any(${sql.param(pageIds)}::uuid[])
      order by id for no key update`,
  );
  return held.length === new Set(pageIds).size;
}
