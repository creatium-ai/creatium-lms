import { randomUUID } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { type AuditActor, type Transaction } from '../../audit.js';
import { cmi5PackageFiles, scormPackageFiles, type scormPackages } from '../../schema.js';
import { type CourseRow } from '../content-values.js';
import { isPackageKind, type PackageKind, packageNow, PACKAGES } from './contents.js';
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

const FILES = { scorm: scormPackageFiles, cmi5: cmi5PackageFiles } as const;

const placesOf = ({ from, items }: Copied): Place[] => [
  { kind: from.kind, itemId: null, newItemId: null },
  ...[...items].map(([itemId, { id, kind }]) => ({ kind, itemId, newItemId: id })),
];

/** The list of files is copied inside the database: one package can have thousands. */
const copyFiles = (tx: Transaction, kind: PackageKind, from: string, to: string) =>
  tx.execute(sql`
    insert into ${FILES[kind]} (package_id, path_key, path, size, content_type)
    select ${to}::uuid, path_key, path, size, content_type
    from ${FILES[kind]} where package_id = ${from}::uuid`);

async function copyLatest(
  tx: Transaction,
  actor: AuditActor,
  { from, to }: Copied,
  { kind, itemId, newItemId }: Place & { kind: PackageKind },
): Promise<void> {
  const latest = await packageNow(tx, kind, from.id, itemId);
  if (!latest) {
    return;
  }
  const { createdAt: _createdAt, ...kept } = latest;
  const id = randomUUID();
  await tx.insert(PACKAGES[kind] as typeof scormPackages).values({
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
    if (isPackageKind(kind)) {
      await copyLatest(tx, actor, copied, { kind, ...place });
    }
  }
}
