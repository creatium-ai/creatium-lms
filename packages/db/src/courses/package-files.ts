import { sql } from 'drizzle-orm';
import { type Transaction } from '../audit.js';
import { cmi5PackageFiles, scormPackageFiles } from '../schema.js';

/** One file of a package, as it is stored below the package's prefix. */
export interface PackageFileRow {
  path: string;
  /** The path without regard to case or to how its accents are written. */
  pathKey: string;
  size: number;
  contentType: string;
}

const TABLES = { scorm: scormPackageFiles, cmi5: cmi5PackageFiles } as const;
const FILES_PER_INSERT = 1000;

/** Keep one copy of the bytes while each package row has its own file metadata. */
export const copyPackageFiles = (
  tx: Transaction,
  kind: keyof typeof TABLES,
  from: string,
  to: string,
) =>
  tx.execute(sql`
    insert into ${TABLES[kind]} (package_id, path_key, path, size, content_type)
    select ${to}::uuid, path_key, path, size, content_type
    from ${TABLES[kind]} where package_id = ${from}::uuid`);

/** Writes the list of a package's files, a thousand at a time: one package can have many more. */
export async function addPackageFiles(
  tx: Transaction,
  kind: keyof typeof TABLES,
  packageId: string,
  files: readonly PackageFileRow[],
): Promise<void> {
  for (let at = 0; at < files.length; at += FILES_PER_INSERT) {
    const batch = files.slice(at, at + FILES_PER_INSERT);
    await tx.insert(TABLES[kind]).values(batch.map((file) => ({ ...file, packageId })));
  }
}
