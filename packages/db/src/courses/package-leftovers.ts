import { and, asc, eq, inArray, lte, notExists, sql } from 'drizzle-orm';
import { openOrganisation } from '../company-access.js';
import { cmi5Packages, lessonFiles, packageLeftovers, scormPackages, videos } from '../schema.js';
import { type Database } from '../sign-in.js';

export interface PackageLeftover {
  storagePrefix: string;
  organisationId: string;
}

/** Deleting one lesson can leave a note for files that other lessons still use. */
export function unusedPackageFiles(db: Database) {
  const usedBy = (table: typeof scormPackages | typeof cmi5Packages) =>
    db
      .select({ id: table.id })
      .from(table)
      .where(eq(table.storagePrefix, packageLeftovers.storagePrefix));
  return and(
    notExists(usedBy(scormPackages)),
    notExists(usedBy(cmi5Packages)),
    notExists(
      db
        .select({ id: videos.id })
        .from(videos)
        .where(eq(videos.storageKey, packageLeftovers.storagePrefix)),
    ),
    notExists(
      db
        .select({ id: lessonFiles.id })
        .from(lessonFiles)
        .where(eq(lessonFiles.storageKey, packageLeftovers.storagePrefix)),
    ),
  );
}

/**
 * Where up to `limit` deleted packages of open companies still have files. A company that is
 * closed keeps everything. Not a place some package, video or lesson file uses: a company that moves in brings
 * its own. Nor one whose time is still to come: files are being stored there. One that somebody
 * holds is left for the next round: the record of its files may be on its way.
 */
export function packageLeftoversOf(db: Database, limit = 50): Promise<PackageLeftover[]> {
  return db
    .select({
      storagePrefix: packageLeftovers.storagePrefix,
      organisationId: packageLeftovers.organisationId,
    })
    .from(packageLeftovers)
    .where(
      and(
        openOrganisation(packageLeftovers.organisationId),
        unusedPackageFiles(db),
        lte(packageLeftovers.removedAt, sql`now()`),
      ),
    )
    .orderBy(asc(packageLeftovers.removedAt))
    .limit(limit)
    .for('update', { of: packageLeftovers, skipLocked: true });
}

/** After storage has let go of the files. */
export async function forgetPackageLeftovers(
  db: Database,
  storagePrefixes: readonly string[],
): Promise<void> {
  if (storagePrefixes.length > 0) {
    await db
      .delete(packageLeftovers)
      .where(inArray(packageLeftovers.storagePrefix, [...storagePrefixes]));
  }
}

/** Puts one that could not be removed behind the others, so it never keeps them waiting. */
export async function postponePackageLeftover(db: Database, storagePrefix: string): Promise<void> {
  await db
    .update(packageLeftovers)
    .set({ removedAt: sql`now()` })
    .where(eq(packageLeftovers.storagePrefix, storagePrefix));
}
