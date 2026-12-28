import { randomUUID } from 'node:crypto';
import { and, asc, eq, isNull } from 'drizzle-orm';
import { recordAudit, type AuditActor, type Transaction } from '../audit.js';
import { isPackageKind, type PackageKind } from '../courses/copy/contents.js';
import { placePackage, type PlaceRefusal } from '../courses/modules/packages.js';
import { holdForItems } from '../courses/modules/publish.js';
import { copyPackageFiles } from '../courses/package-files.js';
import { cmi5Packages, courseItems, libraryItems, scormPackages } from '../schema.js';
import type { Database } from '../sign-in.js';
import { inLibrary } from './read.js';

interface Attach {
  libraryItemId: string;
  courseId: string;
  moduleId: string;
  revision: number;
  wasPublished: boolean;
}

class RefusedPackage extends Error {
  constructor(readonly status: PlaceRefusal) {
    super('The package does not fit in the course');
  }
}

type Entry =
  | { kind: 'scorm'; row: typeof scormPackages.$inferSelect }
  | { kind: 'cmi5'; row: typeof cmi5Packages.$inferSelect };

async function entriesOf(
  tx: Transaction,
  kind: PackageKind,
  org: string,
  item: string,
): Promise<Entry[]> {
  const fromHolder = (table: typeof scormPackages | typeof cmi5Packages) =>
    and(eq(table.organisationId, org), eq(table.libraryItemId, item));
  if (kind === 'scorm') {
    const rows = await tx
      .select()
      .from(scormPackages)
      .where(fromHolder(scormPackages))
      .orderBy(asc(scormPackages.version));
    return rows.map((row) => ({ kind, row }));
  }
  const rows = await tx
    .select()
    .from(cmi5Packages)
    .where(fromHolder(cmi5Packages))
    .orderBy(asc(cmi5Packages.version));
  return rows.map((row) => ({ kind, row }));
}

async function copyEntry(
  tx: Transaction,
  actor: AuditActor,
  entry: Entry,
  courseId: string,
  itemId: string,
) {
  const id = randomUUID();
  const common = {
    id,
    courseId,
    itemId,
    libraryItemId: null,
    libraryKind: null,
    version: 1,
    createdAt: undefined,
    uploadedBy: actor.type === 'scim_token' ? null : actor.id,
  };
  const details = { version: '1', itemId };
  if (entry.kind === 'scorm') {
    await tx.insert(scormPackages).values({ ...entry.row, ...common });
    await recordAudit(tx, actor, {
      action: 'course.scorm_package_added',
      targetId: courseId,
      details: { ...details, scormVersion: entry.row.scormVersion },
    });
  } else {
    await tx.insert(cmi5Packages).values({ ...entry.row, ...common });
    await recordAudit(tx, actor, {
      action: 'course.cmi5_package_added',
      targetId: courseId,
      details,
    });
  }
  await copyPackageFiles(tx, entry.kind, entry.row.id, id);
}

async function attachEntry(tx: Transaction, actor: AuditActor, request: Attach, entry: Entry) {
  const placed = await placePackage(tx, {
    organisationId: actor.organisationId,
    actor,
    courseId: request.courseId,
    kind: entry.kind,
    title: entry.row.title,
    target: { moduleId: request.moduleId },
  });
  if (placed.status !== 'placed') {
    throw new RefusedPackage(placed.status);
  }
  if (!placed.itemId) {
    throw new Error('A library package must attach to a lesson');
  }
  await copyEntry(tx, actor, entry, request.courseId, placed.itemId);
  await tx
    .update(courseItems)
    .set({ libraryItemId: request.libraryItemId })
    .where(eq(courseItems.id, placed.itemId));
  return placed.itemId;
}

async function attach(tx: Transaction, actor: AuditActor, request: Attach) {
  const course = await holdForItems(tx, actor.organisationId, request.courseId);
  if (!course) {
    return { status: 'not_found' } as const;
  }
  if (course.modulesRevision !== request.revision) {
    return { status: 'changed' } as const;
  }
  if (!request.wasPublished && course.published) {
    return { status: 'published_meanwhile' } as const;
  }
  const [item] = await tx
    .select({ kind: libraryItems.kind })
    .from(libraryItems)
    .where(
      and(inLibrary(actor.organisationId, request.libraryItemId), isNull(libraryItems.archivedAt)),
    )
    .for('share');
  if (!item || !isPackageKind(item.kind)) {
    return { status: 'no_package' } as const;
  }
  const entries = await entriesOf(tx, item.kind, actor.organisationId, request.libraryItemId);
  if (!entries.length) {
    return { status: 'no_package' } as const;
  }
  const itemIds: string[] = [];
  for (const entry of entries) {
    itemIds.push(await attachEntry(tx, actor, request, entry));
  }
  return { status: 'attached', itemIds } as const;
}

/** Each manifest entry becomes one lesson; the whole set is rolled back if any entry cannot fit. */
export async function attachLibraryPackage(db: Database, actor: AuditActor, request: Attach) {
  try {
    return await db.transaction((tx) => attach(tx, actor, request));
  } catch (error) {
    if (error instanceof RefusedPackage) {
      return { status: error.status };
    }
    throw error;
  }
}
