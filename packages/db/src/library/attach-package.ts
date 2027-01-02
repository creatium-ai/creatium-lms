import { randomUUID } from 'node:crypto';
import { and, asc, eq, inArray, isNull, or } from 'drizzle-orm';
import { recordAudit, type AuditActor, type Transaction } from '../audit.js';
import { isPackageKind, type PackageKind } from '../courses/copy/contents.js';
import { placeLessons } from '../courses/modules/lessons.js';
import { holdForItems } from '../courses/modules/publish.js';
import { canComeBack } from '../courses/modules/removed.js';
import { notDeleted } from '../courses/not-deleted.js';
import { copyPackageFiles } from '../courses/package-files.js';
import { currentPackage } from '../courses/scorm/order.js';
import {
  cmi5Packages,
  courseItems,
  courseModules,
  courses,
  libraryItems,
  scormPackages,
} from '../schema.js';
import type { Database } from '../sign-in.js';
import { inLibrary } from './read.js';

interface Attach {
  libraryItemId: string;
  courseId: string;
  moduleId: string;
  revision: number;
  wasPublished: boolean;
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

/** A v5 course file shares one byte folder per prefix, so its ordered lessons must be unique. */
async function alreadyHasOrder(
  tx: Transaction,
  { courseId, moduleId }: Pick<Attach, 'courseId' | 'moduleId'>,
  entries: readonly Entry[],
) {
  const prefixes = entries.flatMap(({ kind, row }) =>
    kind === 'scorm' && row.lessonOrder !== null ? [row.storagePrefix] : [],
  );
  if (prefixes.length === 0) {
    return false;
  }
  const [found] = await tx
    .select({ id: courseItems.id })
    .from(courseItems)
    .innerJoin(
      courses,
      and(
        eq(courses.id, courseItems.courseId),
        eq(courses.organisationId, courseItems.organisationId),
        notDeleted,
      ),
    )
    .innerJoin(scormPackages, currentPackage)
    // An invalid module still gets the normal placement refusal.
    .innerJoin(
      courseModules,
      and(eq(courseModules.id, moduleId), eq(courseModules.courseId, courseItems.courseId)),
    )
    .where(
      and(
        eq(courseItems.courseId, courseId),
        inArray(scormPackages.storagePrefix, [...new Set(prefixes)]),
        or(isNull(courseItems.removedAt), canComeBack),
      ),
    )
    .limit(1);
  return found !== undefined;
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
  if (await alreadyHasOrder(tx, request, entries)) {
    return { status: 'ordered_package_already_in_course' } as const;
  }
  return attachEntries(tx, actor, request, item.kind, entries);
}

/** A content package is the only lesson of its upload, so the first says it for all. */
const versionOf = ([first]: readonly Entry[]) =>
  first.kind === 'scorm' ? first.row.scormVersion : undefined;

async function attachEntries(
  tx: Transaction,
  actor: AuditActor,
  { courseId, moduleId, libraryItemId }: Attach,
  kind: PackageKind,
  entries: readonly Entry[],
) {
  const placed = await placeLessons(tx, {
    organisationId: actor.organisationId,
    courseId,
    moduleId,
    kind,
    scormVersion: versionOf(entries),
    groups: [{ title: null, lessons: entries.map(({ row }) => ({ title: row.title })) }],
  });
  if (placed.status !== 'placed') {
    return placed;
  }
  const { itemIds } = placed;
  for (const [index, entry] of entries.entries()) {
    await copyEntry(tx, actor, entry, courseId, itemIds[index]);
  }
  await tx.update(courseItems).set({ libraryItemId }).where(inArray(courseItems.id, itemIds));
  return { status: 'attached', itemIds } as const;
}

/** Each manifest entry becomes one lesson; the whole set is rolled back if any entry cannot fit. */
export function attachLibraryPackage(db: Database, actor: AuditActor, request: Attach) {
  return db.transaction((tx) => attach(tx, actor, request));
}
