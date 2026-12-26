import { randomUUID } from 'node:crypto';
import { desc, sql } from 'drizzle-orm';
import { type AuditActor, type Transaction } from '../../audit.js';
import { cmi5PackageFiles, cmi5Packages, scormPackageFiles, scormPackages } from '../../schema.js';
import { type CourseRow } from '../content-values.js';
import { packagesOf } from '../played.js';
import { type CopiedItems } from './modules.js';

interface Copied {
  from: CourseRow;
  to: CourseRow;
  items: CopiedItems;
}

/** Where a package is played, and where its copy will be. Null: by the course itself. */
interface Place {
  kind: string | null;
  itemId: string | null;
  newItemId: string | null;
}

const TABLES = {
  scorm: { packages: scormPackages, files: scormPackageFiles },
  cmi5: { packages: cmi5Packages, files: cmi5PackageFiles },
} as const;
type PackageKind = keyof typeof TABLES;

const isPackage = (kind: string | null): kind is PackageKind =>
  kind !== null && Object.hasOwn(TABLES, kind);

const placesOf = ({ from, items }: Copied): Place[] => [
  { kind: from.kind, itemId: null, newItemId: null },
  ...[...items].map(([itemId, { id, kind }]) => ({ kind, itemId, newItemId: id })),
];

/** The list of files is copied inside the database: one package can have thousands. */
const copyFiles = (tx: Transaction, kind: PackageKind, from: string, to: string) =>
  tx.execute(sql`
    insert into ${TABLES[kind].files} (package_id, path_key, path, size, content_type)
    select ${to}::uuid, path_key, path, size, content_type
    from ${TABLES[kind].files} where package_id = ${from}::uuid`);

async function copyLatest(
  tx: Transaction,
  actor: AuditActor,
  { from, to }: Copied,
  { kind, itemId, newItemId }: Place & { kind: PackageKind },
): Promise<void> {
  const packages = TABLES[kind].packages as typeof scormPackages;
  const [latest] = await tx
    .select()
    .from(packages)
    .where(packagesOf(packages, from.id, itemId))
    .orderBy(desc(packages.version))
    .limit(1);
  if (!latest) {
    return;
  }
  const { createdAt: _createdAt, ...kept } = latest;
  const id = randomUUID();
  await tx.insert(packages).values({
    ...kept,
    id,
    courseId: to.id,
    itemId: newItemId,
    version: 1,
    uploadedBy: actor.type === 'scim_token' ? null : actor.id,
  });
  await copyFiles(tx, kind, latest.id, id);
}

/**
 * Gives the copy a record of each package that the course plays now. It keeps the storage prefix,
 * so both play the same stored files. Older versions are only there for attempts at them.
 */
export async function copyPackages(
  tx: Transaction,
  actor: AuditActor,
  copied: Copied,
): Promise<void> {
  for (const { kind, ...place } of placesOf(copied)) {
    if (isPackage(kind)) {
      await copyLatest(tx, actor, copied, { kind, ...place });
    }
  }
}
