import { sql } from 'drizzle-orm';
import { type Transaction } from '../audit.js';

const key = (organisationId: string) =>
  sql`hashtextextended('courses.category:' || ${organisationId}::uuid::text, 0)`;

/**
 * For what adds a course to a category that is not read yet. A rename waits for it, and finds the
 * course. To be taken before any row, as a rename does: otherwise each could wait for the other.
 */
export const holdAnyCategory = (tx: Transaction, organisationId: string) =>
  tx.execute(sql`select pg_advisory_xact_lock_shared(${key(organisationId)})`);

/**
 * For a rename or a new category: nobody else files a course, or renames a category, until it is
 * done.
 */
export const holdCategoriesAlone = (tx: Transaction, organisationId: string) =>
  tx.execute(sql`select pg_advisory_xact_lock(${key(organisationId)})`);
