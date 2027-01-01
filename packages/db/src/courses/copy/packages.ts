import { randomUUID } from 'node:crypto';
import { type AuditActor, type Transaction } from '../../audit.js';
import { type scormPackages } from '../../schema.js';
import { type CourseRow } from '../content-values.js';
import { copyPackageFiles } from '../package-files.js';
import { isPackageKind, type PackageKind, packageNow, PACKAGES } from './contents.js';
import { type CopiedItems } from './modules.js';

interface Copied {
  from: CourseRow;
  to: CourseRow;
  items: CopiedItems;
}

/** The ids of the course a package is played in, and of the one that gets it. */
interface Between {
  from: string;
  to: string;
}

/** Where a package is played, and where its copy will be. Null: by the course itself. */
export interface PackagePlayed {
  kind: string | null;
  itemId: string | null;
  newItemId: string | null;
}

const placesOf = ({ from, items }: Copied): PackagePlayed[] => [
  { kind: from.kind, itemId: null, newItemId: null },
  ...[...items].map(([itemId, { id, kind }]) => ({ kind, itemId, newItemId: id })),
];

async function copyLatest(
  tx: Transaction,
  actor: AuditActor,
  { from, to }: Between,
  { kind, itemId, newItemId }: PackagePlayed & { kind: PackageKind },
): Promise<void> {
  const latest = await packageNow(tx, kind, from, itemId);
  if (!latest) {
    return;
  }
  const { createdAt: _createdAt, ...kept } = latest;
  const id = randomUUID();
  await tx.insert(PACKAGES[kind] as typeof scormPackages).values({
    ...kept,
    id,
    courseId: to,
    itemId: newItemId,
    version: 1,
    uploadedBy: actor.type === 'scim_token' ? null : actor.id,
  });
  await copyPackageFiles(tx, kind, latest.id, id);
}

/**
 * Gives the other course a record of the package played now at each of these places, where there is
 * one. It keeps the storage prefix, so both play the same stored files. Older versions are only
 * there for attempts at them.
 */
export async function copyPackagesAt(
  tx: Transaction,
  actor: AuditActor,
  between: Between,
  places: readonly PackagePlayed[],
): Promise<void> {
  for (const { kind, ...place } of places) {
    if (isPackageKind(kind)) {
      await copyLatest(tx, actor, between, { kind, ...place });
    }
  }
}

/** Gives the copy of a whole course a record of each package that the course plays now. */
export const copyPackages = (tx: Transaction, actor: AuditActor, copied: Copied): Promise<void> =>
  copyPackagesAt(tx, actor, { from: copied.from.id, to: copied.to.id }, placesOf(copied));
