import { sql, type SQL } from 'drizzle-orm';
import { type PgTable } from 'drizzle-orm/pg-core';
import { type Transaction } from '../audit.js';
import { rowsOf } from '../courses/raw.js';
import { auditEvents, courseItems, courseModules, courses, libraryItems } from '../schema.js';

/** Where ready-made courses are. An install can give them to a company as soon as it is there. */
export const READY_MADE_TABLES: readonly PgTable[] = [
  courses,
  courseModules,
  courseItems,
  libraryItems,
];

const BY_THE_INSTALL = sql`(e.actor_id is null and e.actor_type = 'person'
  and e.action in ('course.created', 'course.published', 'library_item.created'))`;

// Taking a course, or the list of its learners, as a file is on record too, and changes nothing.
const A_CHANGE = sql`e.action not in
  ('course.exported', 'course.backup_downloaded', 'course.backup_deleted',
    'course.learners_exported')`;

/** Whether the table has a row that someone made, or changed after the install made it. */
const touched = (table: PgTable, organisationId: string, counts = sql`true`): SQL => sql`
  exists (select 1 from ${table} made where made.organisation_id = ${organisationId} and ${counts}
    and (select coalesce(bool_and(${BY_THE_INSTALL}), false) from ${auditEvents} e
      where e.organisation_id = ${organisationId} and e.target_id = made.id
        and ${A_CHANGE}) is false)`;

/**
 * Whether all courses and library items the company has are ready-made ones, as the install gave
 * them. The audit log tells: every change of a course, its modules or the library is in it, only
 * what the install did names no one, and nobody can change or empty it. A deleted course counts as
 * gone, as it does for people.
 */
export async function onlyReadyMade(tx: Transaction, organisationId: string): Promise<boolean> {
  const [found] = await rowsOf<{ touched: boolean }>(
    tx,
    sql`select ${touched(courses, organisationId, sql`made.deleted_at is null`)}
      or ${touched(libraryItems, organisationId)} as touched`,
  );
  return !found.touched;
}
