import { and, desc, eq, sql } from 'drizzle-orm';
import { type Transaction } from '../audit.js';
import { type CourseRow } from '../courses/authoring.js';
import { type PackageTarget } from '../courses/modules/packages.js';
import { written } from '../courses/opens-another.js';
import * as schema from '../schema.js';
import { isForCourse, targetOf } from './place.js';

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
 * A page with its revision: it is written on in place, under one id. Saving it takes a share of its
 * course, so while the caller holds that, nobody does.
 */
async function pageAsWritten(tx: Transaction, pageId: string): Promise<string | undefined> {
  const { id, revision } = lessonPages;
  const [page] = await tx.select({ revision }).from(lessonPages).where(eq(id, pageId));
  return page && `${pageId}@${page.revision}`;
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
  // A course without modules is one item with the course's own id.
  const { kind, contentUrl, videoId, ltiToolId, launchTargetId } = item ?? course;
  const packages = { scorm: scormPackages, cmi5: cmi5Packages };
  const packageId =
    kind === 'scorm' || kind === 'cmi5'
      ? await newestPackage(tx, packages[kind], course.id, itemId)
      : undefined;
  const parts = [
    kind,
    videoId,
    ltiToolId,
    item?.pageId && (await pageAsWritten(tx, item.pageId)),
    item?.fileId,
    packageId,
    launchTargetId,
    written(contentUrl),
  ];
  return parts.map((part) => part ?? '-').join(' ');
}

/**
 * Whether the item of an upload was given other content since that began. One without a note of what
 * its item held is taken to be so: nobody can tell what it would undo.
 *
 * Never for a course without modules: `endUploadsFor` ends its uploads once it opens something else.
 */
export async function changedSince(
  tx: Transaction,
  course: CourseRow,
  upload: Pick<typeof schema.videos.$inferSelect, 'moduleId' | 'itemId' | 'replaces'>,
): Promise<'item_changed' | undefined> {
  const target = targetOf(upload);
  if (isForCourse(course, target)) {
    return undefined;
  }
  const now = await contentHeld(tx, course, target);
  return now === upload.replaces ? undefined : 'item_changed';
}
