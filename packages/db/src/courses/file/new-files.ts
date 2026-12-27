import { and, eq, gt, inArray, sql } from 'drizzle-orm';
import { type Transaction } from '../../audit.js';
import { holdOpenCompany } from '../../company-access.js';
import { packageLeftovers } from '../../schema.js';
import { type Database } from '../../sign-in.js';

/** How long files may take to be stored, and their record to be made, before the sweep may come. */
const TIME_TO_STORE = sql`interval '6 hours'`;

/**
 * Notes where files are about to be stored that no record names yet. Should the API stop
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

/**
 * With the rows that name them. False when it took so long that the sweep may have come. The notes
 * are held before the time is read, by the clock: `now()` is the moment the transaction began.
 */
export async function keepFiles(
  tx: Transaction,
  organisationId: string,
  storagePrefixes: readonly string[],
): Promise<boolean> {
  if (storagePrefixes.length === 0) {
    return true;
  }
  const theirs = and(
    eq(packageLeftovers.organisationId, organisationId),
    inArray(packageLeftovers.storagePrefix, [...storagePrefixes]),
  );
  await tx
    .select({ noted: sql`1` })
    .from(packageLeftovers)
    .where(theirs)
    .for('update');
  const kept = await tx
    .delete(packageLeftovers)
    .where(and(theirs, gt(packageLeftovers.removedAt, sql`clock_timestamp()`)))
    .returning({ storagePrefix: packageLeftovers.storagePrefix });
  return kept.length === storagePrefixes.length;
}

/** The sweep may have come for the files meanwhile, so nothing was written. */
export class FilesGoneError extends Error {}

/** Runs `add`, which writes the rows that name the files, and takes their notes off with it. */
export const withExpectedFiles = <T>(
  db: Database,
  organisationId: string,
  storagePrefixes: readonly string[],
  add: (tx: Transaction) => Promise<T>,
): Promise<T> =>
  db.transaction(async (tx) => {
    if (!(await keepFiles(tx, organisationId, storagePrefixes))) {
      throw new FilesGoneError('storing the files took too long');
    }
    return add(tx);
  });

/**
 * Whether files are still only noted, so that no record names them. A record that is still being
 * written is waited for, as it holds the note.
 */
export const isStillExpected = (
  db: Database,
  organisationId: string,
  storagePrefix: string,
): Promise<boolean> =>
  db.transaction(async (tx) => {
    const noted = await tx
      .select({ storagePrefix: packageLeftovers.storagePrefix })
      .from(packageLeftovers)
      .where(
        and(
          eq(packageLeftovers.organisationId, organisationId),
          eq(packageLeftovers.storagePrefix, storagePrefix),
        ),
      )
      .for('update');
    return noted.length > 0;
  });
