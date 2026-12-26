import { and, eq, isNull, or, sql } from 'drizzle-orm';
import { recordAudit, type AuditActor, type Transaction } from '../audit.js';
import { type CourseRow } from '../courses/authoring.js';
import { type PackageTarget, placeInModules } from '../courses/modules/packages.js';
import { holdForItems } from '../courses/modules/publish.js';
import { itemColumns } from '../courses/modules/values.js';
import * as schema from '../schema.js';
import { type Database } from '../sign-in.js';
import { givingWay, holdCompanyLast, holdCourseOfUpload } from './give-way.js';
import { changedSince } from './held.js';
import { isForCourse, refusalOfPlace, targetOf, type UploadPlaceRefusal } from './place.js';
import { type VideoRow } from './uploads.js';

const { courseItems, courses, videos } = schema;

const DEFAULT_PERCENT = 90;

/** What reading the stored file back found. */
export interface ProbedVideo {
  contentType: 'video/mp4' | 'video/webm';
  codecs: string;
  durationSeconds: number;
}

/**
 * `has_modules`: it was divided into modules while the file came in. `no_place`: the module or the
 * item it was for is no longer in the course. `item_changed`: the item holds something else than
 * when the upload began, such as a newer upload.
 */
export type AttachRefusal = 'not_found' | 'not_completing' | 'item_changed' | UploadPlaceRefusal;
export type AttachResult =
  | {
      status: 'attached';
      course: CourseRow;
      video: VideoRow;
      replacedVideoId: string | null;
      /** The item that plays it. Null for an upload to the course itself. */
      itemId: string | null;
    }
  | { status: AttachRefusal };

async function lockedFor(tx: Transaction, organisationId: string, videoId: string) {
  const mine = and(eq(videos.id, videoId), eq(videos.organisationId, organisationId));
  // The course first, as deleting a course does: the other way round the two could deadlock.
  // A launch takes a share of this row, so no launch sees half a swap.
  const [upload] = await tx.select().from(videos).where(mine);
  // Only a change of its items moves on how far people are, which wants the rules held too.
  const holdIt = upload && targetOf(upload) ? holdForItems : holdCourseOfUpload;
  const course = upload?.courseId ? await holdIt(tx, organisationId, upload.courseId) : undefined;
  const [video] = await tx
    .select()
    .from(videos)
    .where(and(mine, eq(videos.state, 'completing')))
    .for('update');
  return { video, course };
}

async function makeReady(
  tx: Transaction,
  { id }: VideoRow,
  probed: ProbedVideo,
  place: { moduleId?: null; itemId?: string } = {},
): Promise<VideoRow> {
  const [ready] = await tx
    .update(videos)
    .set({ ...probed, ...place, state: 'ready', readyAt: sql`now()` })
    .where(eq(videos.id, id))
    .returning();
  return ready;
}

interface Attached {
  course: CourseRow;
  video: VideoRow;
  replacedVideoId: string | null;
  itemId: string | null;
}

async function attachToCourse(
  tx: Transaction,
  course: CourseRow,
  upload: VideoRow,
  probed: ProbedVideo,
): Promise<Attached> {
  const video = await makeReady(tx, upload, probed);
  const [swapped] = await tx
    .update(courses)
    .set({
      kind: 'video',
      videoId: video.id,
      contentUrl: null,
      launchTargetId: null,
      ltiToolId: null,
      durationSeconds: probed.durationSeconds,
      completionRule: 'watched_share',
      // As one item it is another now, so a save of its modules from before is refused.
      modulesRevision: course.modulesRevision + 1,
      completionPercent: course.kind === 'video' ? course.completionPercent : DEFAULT_PERCENT,
      updatedAt: sql`now()`,
    })
    .where(eq(courses.id, course.id))
    .returning();
  return { video, course: swapped, replacedVideoId: course.videoId, itemId: upload.itemId };
}

const EXTENSION = /\.[a-z][a-z0-9]{0,4}$/i;

/** Puts the file in the item it was sent to, or in a new one at the end of the module. */
async function attachToItem(
  tx: Transaction,
  course: CourseRow,
  upload: VideoRow,
  target: PackageTarget,
  { durationSeconds, ...probed }: ProbedVideo,
): Promise<Attached | { status: AttachRefusal }> {
  const placed = await placeInModules(tx, course, target, {
    kind: 'video',
    title: upload.fileName.replace(EXTENSION, ''),
    columns: (held) =>
      itemColumns({
        kind: 'video',
        contentUrl: null,
        videoId: upload.id,
        durationSeconds,
        completionRule: 'watched_share',
        completionPercent: held?.kind === 'video' ? held.completionPercent : DEFAULT_PERCENT,
      }),
  });
  if (placed.status !== 'placed') {
    return placed;
  }
  const { itemId, replacedVideoId } = placed;
  // A new item is written down here, so that a completion asked for again finds it.
  const place = { moduleId: null, itemId };
  const video = await makeReady(tx, upload, { ...probed, durationSeconds }, place);
  return { course: placed.course, video, replacedVideoId, itemId };
}

const recordAttached = (
  tx: Transaction,
  actor: AuditActor,
  { contentType }: ProbedVideo,
  { course, video, replacedVideoId, itemId }: Attached,
): Promise<void> =>
  recordAudit(tx, actor, {
    action: 'course.video_attached',
    targetId: course.id,
    details: {
      videoId: video.id,
      contentType,
      ...(itemId !== null && { itemId }),
      ...(replacedVideoId !== null && { replacedVideoId }),
    },
  });

/**
 * Makes a completed upload what its course, or an item of it, plays, in place of an address or an
 * earlier file. The place is looked at again: it never goes anywhere but where it was sent.
 * Attempts are left as they are: completion stays, credited time stays, progress only grows.
 */
export function attachVideo(
  db: Database,
  actor: AuditActor,
  videoId: string,
  probed: ProbedVideo,
): Promise<AttachResult> {
  return givingWay(db, async (tx) => {
    const { video, course } = await lockedFor(tx, actor.organisationId, videoId);
    if (!video) {
      return { status: 'not_completing' };
    }
    if (!course) {
      return { status: 'not_found' };
    }
    const target = targetOf(video);
    const refused =
      (await refusalOfPlace(tx, course, target)) ?? (await changedSince(tx, course, video));
    if (refused) {
      return { status: refused };
    }
    const attached =
      !target || isForCourse(course, target)
        ? await attachToCourse(tx, course, video, probed)
        : await attachToItem(tx, course, video, target, probed);
    if ('status' in attached) {
      return attached;
    }
    // The reservation is now a ready file. Count the resulting course exactly once.
    await holdCompanyLast(tx, actor.organisationId, 0);
    await recordAttached(tx, actor, probed, attached);
    return { status: 'attached', ...attached };
  });
}

/**
 * The course this file was uploaded to, while it plays it, to answer a completion that is asked for
 * again. A copy of that course plays the same file.
 */
export async function findAttachedCourse(
  db: Database,
  organisationId: string,
  videoId: string,
): Promise<CourseRow | undefined> {
  const [found] = await db
    .select({ course: courses })
    .from(courses)
    .innerJoin(videos, and(eq(videos.id, courses.videoId), eq(videos.courseId, courses.id)))
    .where(and(eq(videos.id, videoId), eq(courses.organisationId, organisationId)));
  return found?.course;
}

/** The same for a file that was uploaded to a module or an item: the item that plays it. */
export async function findAttachedItem(
  db: Database,
  organisationId: string,
  videoId: string,
): Promise<{ course: CourseRow; itemId: string } | undefined> {
  const isInItem = and(
    eq(courseItems.id, videos.itemId),
    eq(courseItems.courseId, courses.id),
    eq(courseItems.videoId, videos.id),
    isNull(courseItems.removedAt),
  );
  // The only item of a course without modules has the course's own id.
  const isTheCourse = and(eq(courses.id, videos.itemId), eq(courses.videoId, videos.id));
  const [found] = await db
    .select({ course: courses, itemId: sql<string>`${videos.itemId}::text` })
    .from(videos)
    .innerJoin(courses, eq(courses.id, videos.courseId))
    .leftJoin(courseItems, isInItem)
    .where(
      and(
        eq(videos.id, videoId),
        eq(videos.organisationId, organisationId),
        or(eq(courseItems.id, videos.itemId), isTheCourse),
      ),
    );
  return found;
}
