import { sql } from 'drizzle-orm';
import { type Transaction } from '../audit.js';

const key = (organisationId: string) =>
  sql`hashtextextended('courses.category:' || ${organisationId}::uuid::text, 0)`;

/**
 * For a save that may file the course under a category. A rename waits for it, and finds the
 * course. To be taken before any row, as a rename does: otherwise each could wait for the other.
 */
export async function holdCategories(
  tx: Transaction,
  organisationId: string,
  { category }: { category?: string | null },
): Promise<void> {
  if (category) {
    await tx.execute(sql`select pg_advisory_xact_lock_shared(${key(organisationId)})`);
  }
}

/** For a rename: nobody else files a course, or renames a category, until it is done. */
export const holdCategoriesAlone = (tx: Transaction, organisationId: string) =>
  tx.execute(sql`select pg_advisory_xact_lock(${key(organisationId)})`);
