import { sql } from 'drizzle-orm';
import { check, foreignKey, uniqueIndex, type AnyPgColumn } from 'drizzle-orm/pg-core';
import { libraryItems } from './library-items.js';

type Owner = Record<
  'courseId' | 'itemId' | 'organisationId' | 'libraryItemId' | 'libraryKind' | 'version',
  AnyPgColumn
>;

export const packageOwner = (table: string, kind: 'scorm' | 'cmi5', t: Owner) => [
  check(
    `${table}_one_owner`,
    sql`(${t.courseId} is null) <> (${t.libraryItemId} is null)
      and (${t.libraryItemId} is null or ${t.itemId} is null)`,
  ),
  check(
    `${table}_library_kind`,
    sql`${t.libraryKind} is not distinct from
      (case when ${t.libraryItemId} is not null then ${sql.raw(`'${kind}'`)} end)`,
  ),
  foreignKey({
    name: `${table}_library_owner_fk`,
    columns: [t.libraryItemId, t.organisationId, t.libraryKind],
    foreignColumns: [libraryItems.id, libraryItems.organisationId, libraryItems.kind],
  }).onDelete('cascade'),
  uniqueIndex(`${table}_library_entry`)
    .on(t.libraryItemId, t.version)
    .where(sql`${t.libraryItemId} is not null`),
];
