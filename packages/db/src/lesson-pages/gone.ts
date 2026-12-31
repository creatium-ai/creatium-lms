import { inArray, sql, type SQLWrapper } from 'drizzle-orm';
import { type Transaction } from '../audit.js';
import { lessonPages } from '../schema.js';

/**
 * Notes on these pages that their lesson is deleted for good, with its course or before it. Only
 * the lesson told whose page it is: without this, one that nothing names could be found again.
 */
export const pagesAreGone = (tx: Transaction, ids: SQLWrapper | string[]) =>
  tx
    .update(lessonPages)
    .set({ courseGoneAt: sql`now()` })
    .where(inArray(lessonPages.id, ids));
