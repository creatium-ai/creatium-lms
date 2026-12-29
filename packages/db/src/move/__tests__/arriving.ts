import { eq } from 'drizzle-orm';
import { type TestDb } from '../../__tests__/test-db.js';
import { bootstrapFirstAdmin } from '../../first-admin.js';
import * as schema from '../../schema.js';
import { startMoveIn } from '../arrive.js';
import { movedTableNames } from '../tables.js';
import { tablesToTie, tieMovedPage, writeMovedPage } from '../write.js';
import { type Copy } from './copy.js';

export const ROLE = 'it_admin';
export const SUBJECT = 'account-on-the-new-server';

/** An LMS that was just installed, whose first admin has signed in. */
export async function newLms(db: TestDb, email: string): Promise<string> {
  const organisationName = 'My organization';
  await bootstrapFirstAdmin(db, { email, organisationName, role: ROLE, adminRoles: [ROLE] });
  const [admin] = await db
    .update(schema.users)
    .set({ externalId: SUBJECT, status: 'active' })
    .where(eq(schema.users.email, email))
    .returning();
  return admin.id;
}

/** Writes a whole copy the way the new LMS does: one transaction for each page of `size` rows. */
export async function writeAll(db: TestDb, organisationId: string, copy: Copy, size = 3) {
  const pages = (table: string) =>
    Array.from({ length: Math.ceil(copy[table].length / size) }, (_, i) =>
      copy[table].slice(i * size, (i + 1) * size),
    );
  for (const table of movedTableNames().filter((name) => name !== 'organisations')) {
    for (const rows of pages(table)) {
      await db.transaction((tx) => writeMovedPage(tx, organisationId, table, rows));
    }
  }
  for (const table of tablesToTie()) {
    for (const rows of pages(table)) {
      await db.transaction((tx) => tieMovedPage(tx, organisationId, table, rows));
    }
  }
}

/** The company as far as every row being there. It is still closed. `first` runs before the rows. */
export async function arrive(
  db: TestDb,
  adminId: string,
  copy: Copy,
  first: () => Promise<unknown> = () => Promise.resolve(),
): Promise<string> {
  const [company] = copy.organisations;
  const started = await startMoveIn(db, { adminId, company });
  if (started !== 'started') {
    throw new Error(`the move did not start: ${started}`);
  }
  await first();
  await writeAll(db, company.id as string, copy);
  return company.id as string;
}
