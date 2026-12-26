import { and, desc, eq, sql } from 'drizzle-orm';
import { type Transaction } from '../audit.js';
import { type CourseRow } from '../courses/authoring.js';
import { type PackageTarget } from '../courses/modules/packages.js';
import * as schema from '../schema.js';
import { targetOf } from './place.js';

const { cmi5Packages, courseItems, lessonPages, scormPackages } = schema;

/** The newest package of an item. A package put in a course before it had modules names no item. */
async function newestPackage(
  tx: Transaction,
  packages: typeof scormPackages | typeof cmi5Packages,
  courseId: string,
  itemId: string,
): Promise<string | undefined> {
  const isOfItem = sql`coalesce(${packages.itemId}, ${packages.courseId}) = ${itemId}::uuid`;
  const [newest] = await tx
    .select({ id: packages.id })
    .from(packages)
    .where(and(eq(packages.courseId, courseId), isOfItem))
    .orderBy(desc(packages.version))
    .limit(1);
  return newest?.id;
}

/**
 * What the item an upload replaces holds, as a text that stays the same until it is given other
 * content: another title, place or length is no other content. Null for an upload that replaces no
 * item. The caller holds the course, and the item is in it.
 */
export async function contentHeld(
  tx: Transaction,
  course: CourseRow,
  target: PackageTarget | undefined,
): Promise<string | null> {
  if (!target || !('itemId' in target)) {
    return null;
  }
  const { itemId } = target;
  const [item] = await tx.select().from(courseItems).where(eq(courseItems.id, itemId));
  if (item?.pageId) {
    // Editing a draft keeps its id. Hold the revision until the upload starts or attaches.
    const [page] = await tx
      .select({ revision: lessonPages.revision })
      .from(lessonPages)
      .where(
        and(eq(lessonPages.id, item.pageId), eq(lessonPages.organisationId, course.organisationId)),
      )
      .for('share');
    return `page ${item.pageId} ${page.revision}`;
  }
  // A course without modules is one item with the course's own id.
  const { kind, contentUrl, videoId, ltiToolId } = item ?? course;
  const packages = { scorm: scormPackages, cmi5: cmi5Packages };
  const packageId =
    kind === 'scorm' || kind === 'cmi5'
      ? await newestPackage(tx, packages[kind], course.id, itemId)
      : undefined;
  const parts = [kind, videoId, ltiToolId, item?.pageId, packageId, contentUrl];
  return parts.map((part) => part ?? '-').join(' ');
}

/**
 * Whether the item of an upload was given other content since that began. One without a note of what
 * its item held is taken to be so: nobody can tell what it would undo.
 */
export async function changedSince(
  tx: Transaction,
  course: CourseRow,
  upload: Pick<typeof schema.videos.$inferSelect, 'moduleId' | 'itemId' | 'replaces'>,
): Promise<'item_changed' | undefined> {
  const now = await contentHeld(tx, course, targetOf(upload));
  return now === upload.replaces ? undefined : 'item_changed';
}
