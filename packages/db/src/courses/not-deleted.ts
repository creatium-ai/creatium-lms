import { isNotNull, isNull, type SQL, sql } from 'drizzle-orm';
import { courses } from '../schema.js';

/**
 * For every read of `courses`: a deleted one is kept for a month, and nobody may find it. The test
 * `deleted-courses.test.ts` fails for a statement without this.
 */
export const notDeleted: SQL = isNull(courses.deletedAt);
export const isDeleted: SQL = isNotNull(courses.deletedAt);

/** The same for SQL written by hand, where the table has the given name. */
export const notDeletedIn = (table: 'c' | 'dc'): SQL => sql.raw(`${table}.deleted_at is null`);
