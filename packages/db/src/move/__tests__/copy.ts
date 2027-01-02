import { eq, sql } from 'drizzle-orm';
import { textDocument } from '../../__tests__/cmi5-seeds.js';
import { seedEveryTable } from '../../__tests__/every-table-seeds.js';
import { renewIdsInside } from '../../__tests__/ids-inside.js';
import { type TestDb } from '../../__tests__/test-db.js';
import * as schema from '../../schema.js';
import { readMovedPage, type MovedRow } from '../read.js';
import { movedTableNames } from '../tables.js';

export type Copy = Record<string, MovedRow[]>;

/** A company with something in every table, and a place one of its people left a course at. */
export async function seedCompany(db: TestDb): Promise<string> {
  const organisationId = await seedEveryTable(db);
  await renewIdsInside(db, organisationId);
  await db
    .update(schema.scormPackages)
    .set({ lessonOrder: { identifier: 'B', rule: { id: 'A' } } })
    .where(eq(schema.scormPackages.organisationId, organisationId));
  const [at] = await db
    .select({ registrationId: schema.cmi5Registrations.id, userId: schema.enrolments.userId })
    .from(schema.cmi5Registrations)
    .innerJoin(schema.attempts, eq(schema.attempts.id, schema.cmi5Registrations.attemptId))
    .innerJoin(schema.enrolments, eq(schema.enrolments.id, schema.attempts.enrolmentId))
    .where(eq(schema.cmi5Registrations.organisationId, organisationId));
  await db
    .insert(schema.xapiDocuments)
    .values({ ...at, documentId: 'bookmark', ...textDocument('page 4') });
  return organisationId;
}

/** Everything of one company, page by page, as the new LMS asks for it. */
export async function copyOf(db: TestDb, organisationId: string): Promise<Copy> {
  const copy: Copy = {};
  for (const table of movedTableNames()) {
    copy[table] = [];
    for (let after: string[] | null | undefined; after !== null;) {
      const page = await readMovedPage(db, organisationId, table, after);
      copy[table].push(...page.rows);
      after = page.next;
    }
  }
  return copy;
}

/** The names of all tables of the database, asked of the database itself. */
export async function everyTable(db: TestDb): Promise<string[]> {
  const { rows } = await db.execute<{ name: string }>(sql`
    select table_name as name from information_schema.tables
    where table_schema = 'public' and table_type = 'BASE TABLE' order by 1`);
  return rows.map(({ name }) => name);
}

export async function columnsOf(db: TestDb, table: string): Promise<string[]> {
  const { rows } = await db.execute<{ name: string }>(sql`
    select column_name as name from information_schema.columns
    where table_schema = 'public' and table_name = ${table}`);
  return rows.map(({ name }) => name);
}
