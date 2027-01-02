import { sql, type SQL } from 'drizzle-orm';
import { type Transaction } from '../audit.js';
import { rowsIn } from '../lti/launches.js';
import { type Database } from '../sign-in.js';

/** A directory has signed in with a key that still works. */
export const syncsPeople = (organisationId: SQL): SQL =>
  sql`exists (select 1 from scim_tokens s where s.organisation_id = ${organisationId}
    and s.revoked_at is null and s.last_used_at is not null)`;

/** Only then may a webhook have the ids the directory sync gives. */
export async function usesDirectorySync(
  db: Database | Transaction,
  organisationId: string,
): Promise<boolean> {
  const query = sql`select ${syncsPeople(sql`${organisationId}::uuid`)} as "uses"`;
  const [row] = await rowsIn<{ uses: boolean }>(db, query);
  return row.uses;
}
