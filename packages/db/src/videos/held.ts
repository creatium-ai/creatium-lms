import { and, desc, eq, ne, sql } from 'drizzle-orm';
import { type Transaction } from '../audit.js';
import { type CourseRow } from '../courses/authoring.js';
import { type PackageTarget } from '../courses/modules/packages.js';
import { notDeleted } from '../courses/not-deleted.js';
import { written } from '../courses/opens-another.js';
import { filesOfItem } from '../lesson-files/of-item.js';
import * as schema from '../schema.js';
import { captionsSavedAt } from './captions-seen.js';
import { isForCourse, targetOf } from './place.js';

const { assessmentSkills, cmi5Packages, courseItems, courses, lessonPages, scormPackages, videos } =
  schema;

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
 * The uploaded files or the page of an item, in one place as no item has both. With a place for each,
 * what an upload noted before files could be lessons would no longer be the same text.
 */
async function fileOrPage(
  tx: Transaction,
  { pageId, ...item }: Pick<typeof courseItems.$inferSelect, 'fileId' | 'moreFileIds' | 'pageId'>,
) {
  return filesOfItem(item).join() || (pageId && (await pageAsWritten(tx, pageId)));
}

/** The captions of a video: the sweep takes them along with the file, so they are part of it. */
async function captionsAsSaved(tx: Transaction, videoId: string): Promise<string | undefined> {
  const saved = Object.entries(await captionsSavedAt(tx, videoId));
  const each = saved.map(([language, at]) => `${language}@${at?.getTime()}`);
  return each.length > 0 ? each.sort().join() : undefined;
}

/** The kind of an item, with the skills picked for an assessment: those go when it is replaced. */
async function kindWithSkills(tx: Transaction, kind: string | null, itemId: string) {
  const { courseItemId, skillId } = assessmentSkills;
  const picked = await tx
    .select({ skillId })
    .from(assessmentSkills)
    .where(eq(courseItemId, itemId));
  // Nothing is said of none, as before skills were looked at: such an upload may still be to end.
  return picked.length > 0
    ? `${kind}+${picked
        .map((one) => one.skillId)
        .sort()
        .join()}`
    : kind;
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
  const { kind, contentUrl, videoId, ltiToolId, ltiParams, launchTargetId } = item ?? course;
  const packages = { scorm: scormPackages, cmi5: cmi5Packages };
  const packageId =
    kind === 'scorm' || kind === 'cmi5'
      ? await newestPackage(tx, packages[kind], course.id, itemId)
      : undefined;
  const parts = [
    await kindWithSkills(tx, kind, itemId),
    videoId,
    ltiToolId,
    // What was chosen in the tool: another choice can be at the same address.
    ltiParams,
    item && (await fileOrPage(tx, item)),
    packageId,
    launchTargetId,
    written(contentUrl),
    // The last, and without a space: see `withoutCaptions`.
    videoId && (await captionsAsSaved(tx, videoId)),
  ];
  return parts.map((part) => part ?? '-').join(' ');
}

const withoutCaptions = (held: string | null) => held?.slice(0, held.lastIndexOf(' '));

/**
 * Holds the uploaded video of an item to the end: whoever saves captions holds it too, so none are
 * saved between a look at them and the swap. Two lessons that let go of one video wait for each
 * other here, so the second sees that nothing else plays it.
 */
async function holdVideoOf(tx: Transaction, itemId: string): Promise<string | undefined> {
  const [item] = await tx
    .select({ videoId: courseItems.videoId })
    .from(courseItems)
    .where(eq(courseItems.id, itemId));
  if (!item?.videoId) {
    return undefined;
  }
  await tx
    .select({ id: videos.id })
    .from(videos)
    .where(eq(videos.id, item.videoId))
    .for('no key update');
  return item.videoId;
}

/** Whether something else that people can reach plays this video, so it keeps its captions. */
async function isPlayedElsewhere(tx: Transaction, videoId: string, itemId: string) {
  const [asCourse] = await tx
    .select({ id: courses.id })
    .from(courses)
    .where(and(eq(courses.videoId, videoId), notDeleted))
    .limit(1);
  const [inLesson] = await tx
    .select({ id: courseItems.id })
    .from(courseItems)
    .innerJoin(courses, eq(courses.id, courseItems.courseId))
    .where(and(eq(courseItems.videoId, videoId), ne(courseItems.id, itemId), notDeleted))
    .limit(1);
  return asCourse !== undefined || inLesson !== undefined;
}

/**
 * Whether the item of an upload was given other content since that began. One without a note of what
 * its item held is taken to be so: nobody can tell what it would undo. Other captions count only
 * when they would go with the video: while something else plays that, they stay.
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
  const itemId = target && 'itemId' in target ? target.itemId : undefined;
  const videoId = itemId && (await holdVideoOf(tx, itemId));
  const now = await contentHeld(tx, course, target);
  if (now === upload.replaces) {
    return undefined;
  }
  const onlyCaptions = videoId && withoutCaptions(now) === withoutCaptions(upload.replaces);
  return onlyCaptions && (await isPlayedElsewhere(tx, videoId, itemId))
    ? undefined
    : 'item_changed';
}
