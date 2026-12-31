import { readFileSync } from 'node:fs';
import { sql } from 'drizzle-orm';
import { openTestDb } from './test-db.js';

/** Only the disposable in-memory database sees the unnumbered migration. */
export async function openCertificateTestDb() {
  const t = await openTestDb();
  const path = new URL('../../provisional/course-certificates.sql', import.meta.url);
  for (const statement of readFileSync(path, 'utf8').split('--> statement-breakpoint')) {
    await t.db.execute(sql.raw(statement));
  }
  return t;
}
