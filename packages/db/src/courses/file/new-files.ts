import { and, eq, gt, inArray, sql } from 'drizzle-orm';
import { type Transaction } from '../../audit.js';
import { holdOpenCompany } from '../../company-access.js';
import { packageLeftovers } from '../../schema.js';
import { type Database } from '../../sign-in.js';

/** How long files may take to be stored, and their course to be made, before the sweep may come. */
const TIME_TO_STORE = sql`interval '6 hours'`;
/** More than it takes to write the course once its files are kept: the sweep must not come then. */
const TIME_TO_WRITE = sql`interval '10 minutes'`;

/**
 * Notes where files are about to be stored for a course that is not there yet. Should the API stop
 * halfway, the sweep of package files finds them here and takes them away.
 */
export const expectFiles = (
  db: Database,
  organisationId: string,
  storagePrefixes: readonly string[],
): Promise<void> =>
  db.transaction(async (tx) => {
    await holdOpenCompany(tx, organisationId, 'share');
    if (storagePrefixes.length > 0) {
      const removedAt = sql`now() + ${TIME_TO_STORE}`;
      await tx
        .insert(packageLeftovers)
        .values(
          storagePrefixes.map((storagePrefix) => ({ storagePrefix, organisationId, removedAt })),
        );
    }
  });

/** With the rows that name them. False when it took so long that the sweep may have come. */
export async function keepFiles(
  tx: Transaction,
  organisationId: string,
  storagePrefixes: readonly string[],
): Promise<boolean> {
  if (storagePrefixes.length === 0) {
    return true;
  }
  const kept = await tx
    .delete(packageLeftovers)
    .where(
      and(
        eq(packageLeftovers.organisationId, organisationId),
        inArray(packageLeftovers.storagePrefix, [...storagePrefixes]),
        // By the clock: the transaction can have waited long for its locks since `now()`.
        gt(packageLeftovers.removedAt, sql`clock_timestamp() + ${TIME_TO_WRITE}`),
      ),
    )
    .returning({ storagePrefix: packageLeftovers.storagePrefix });
  return kept.length === storagePrefixes.length;
}
