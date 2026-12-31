import { randomUUID } from 'node:crypto';
import { and, asc, count, eq, getTableColumns, inArray, sql } from 'drizzle-orm';
import { type VideoRefusal } from '../audit-videos.js';
import { recordAudit, type AuditActor, type Transaction } from '../audit.js';
import { type PackageTarget } from '../courses/modules/packages.js';
import * as schema from '../schema.js';
import { TAKES_A_PLACE } from './begun.js';
import { type Database } from '../sign-in.js';
import { givingWay, holdCompanyLast, holdCourseOfUpload } from './give-way.js';
import { contentHeld } from './held.js';
import { refusalOfPlace, type UploadPlaceRefusal } from './place.js';
import {
  AT_REST,
  completionDeadline,
  completionId,
  OPEN_STATES,
  ownsCompletion,
  UPLOAD_IDLE,
  type VideoCompletionClaim,
} from './states.js';

const { videos } = schema;

export type { VideoCompletionClaim } from './states.js';

export type VideoRow = typeof videos.$inferSelect;

export interface UploadLimits {
  maxBytes: number;
  partSize: number;
  openPerCourse: number;
  openPerOrganisation: number;
}

export interface NewUpload {
  courseId: string;
  /** Where in the course it goes. Left out, it is the course's own content. */
  target?: PackageTarget;
  fileName: string;
  byteSize: number;
}

export type StartRefusal = 'not_found' | UploadPlaceRefusal | 'too_large' | 'too_many_uploads';
export type StartResult = { status: 'started'; video: VideoRow } | { status: StartRefusal };

const openIn = (organisationId: string) =>
  and(eq(videos.organisationId, organisationId), inArray(videos.state, OPEN_STATES));

/** One upload that is still waited for. */
const awaited = (organisationId: string, id: string) =>
  and(
    eq(videos.id, id),
    eq(videos.organisationId, organisationId),
    sql`${videos.expiresAt} > now()`,
  );

async function openCount(db: Database | Transaction, organisationId: string, courseId?: string) {
  const ofCourse = courseId ? eq(videos.courseId, courseId) : undefined;
  const [row] = await db
    .select({ n: count() })
    .from(videos)
    .where(and(openIn(organisationId), TAKES_A_PLACE, ofCourse));
  return row.n;
}

async function placeToStart(
  tx: Transaction,
  actor: AuditActor,
  upload: NewUpload,
  limits: UploadLimits,
): Promise<StartRefusal | { replaces: string | null }> {
  // Held to the end, so two starts for one course are counted one after the other.
  const course = await holdCourseOfUpload(tx, actor.organisationId, upload.courseId);
  if (!course) {
    return 'not_found';
  }
  const nowhere = await refusalOfPlace(tx, course, upload.target);
  if (nowhere) {
    return nowhere;
  }
  if (upload.byteSize > limits.maxBytes) {
    return 'too_large';
  }
  const full =
    (await openCount(tx, actor.organisationId, upload.courseId)) >= limits.openPerCourse ||
    (await openCount(tx, actor.organisationId)) >= limits.openPerOrganisation;
  return full ? 'too_many_uploads' : { replaces: await contentHeld(tx, course, upload.target) };
}

/** Writes the row before storage hears of the upload, so every stored file has had a row. */
export function startVideoUpload(
  db: Database,
  actor: AuditActor,
  upload: NewUpload,
  limits: UploadLimits,
): Promise<StartResult> {
  return givingWay(db, async (tx) => {
    const place = await placeToStart(tx, actor, upload, limits);
    if (typeof place === 'string') {
      return { status: place };
    }
    await holdCompanyLast(tx, actor.organisationId, upload.byteSize);
    const id = randomUUID();
    const [video] = await tx
      .insert(videos)
      .values({
        id,
        organisationId: actor.organisationId,
        courseId: upload.courseId,
        ...upload.target,
        replaces: place.replaces,
        uploadedBy: actor.type === 'scim_token' ? null : actor.id,
        storageKey: `videos/${actor.organisationId}/${id}`,
        fileName: upload.fileName,
        byteSize: upload.byteSize,
        partSize: limits.partSize,
        expiresAt: sql`now() + ${UPLOAD_IDLE}`,
      })
      .returning();
    await recordAudit(tx, actor, { action: 'video_upload.started', targetId: id, details: {} });
    return { status: 'started', video };
  });
}

/** An upload still open in the organisation, whatever course it is for. */
export async function findVideoUpload(
  db: Database,
  organisationId: string,
  id: string,
): Promise<VideoRow | undefined> {
  const [video] = await db
    .select()
    .from(videos)
    .where(and(eq(videos.id, id), openIn(organisationId), sql`${videos.expiresAt} > now()`));
  return video;
}

/** The uploads still open for a course, oldest first. */
export function listVideoUploads(
  db: Database,
  organisationId: string,
  courseId: string,
): Promise<VideoRow[]> {
  return db
    .select()
    .from(videos)
    .where(
      and(openIn(organisationId), eq(videos.courseId, courseId), sql`${videos.expiresAt} > now()`),
    )
    .orderBy(asc(videos.createdAt), asc(videos.id));
}

/** Before a part is read: the upload is open, and its wait for the next part starts again. */
export async function leasePart(
  db: Database,
  organisationId: string,
  id: string,
): Promise<VideoRow | undefined> {
  const [video] = await db
    .update(videos)
    .set({ expiresAt: sql`now() + ${UPLOAD_IDLE}` })
    .where(and(awaited(organisationId, id), eq(videos.state, 'uploading')))
    .returning();
  return video;
}

/**
 * Only one caller completes an upload at a time; a part cannot start once this has. One whose
 * API stopped half way can be claimed again, so a restart never costs the author the upload.
 */
export async function claimCompletion(
  db: Database,
  organisationId: string,
  id: string,
): Promise<(VideoRow & VideoCompletionClaim) | undefined> {
  const [video] = await db
    .update(videos)
    .set({ state: 'completing', expiresAt: sql`now() + ${UPLOAD_IDLE}` })
    .where(and(awaited(organisationId, id), AT_REST))
    .returning({ ...getTableColumns(videos), completionDeadline });
  return video;
}

/** After completing failed for a reason that may pass: the caller can try again. */
export async function reopenUpload(
  db: Database,
  claim: VideoCompletionClaim | string,
): Promise<void> {
  await db
    .update(videos)
    .set({ state: 'uploading', expiresAt: sql`now() + ${UPLOAD_IDLE}` })
    .where(and(eq(videos.id, completionId(claim)), ownsCompletion(claim)));
}

/**
 * Hands an open upload to the sweep, which removes what storage holds of it, and records why.
 * Nobody cancels one while its parts are being joined: it is the course's video in a moment.
 */
export function endVideoUpload(
  db: Database,
  actor: AuditActor,
  claim: VideoCompletionClaim | string,
  why: { cancelled: true } | { refused: VideoRefusal },
): Promise<boolean> {
  const id = completionId(claim);
  return db.transaction(async (tx) => {
    const ended = await tx
      .update(videos)
      .set({ state: 'deleting' })
      .where(
        and(
          eq(videos.id, id),
          eq(videos.organisationId, actor.organisationId),
          'refused' in why ? ownsCompletion(claim) : AT_REST,
        ),
      )
      .returning({ id: videos.id });
    if (ended.length === 0) {
      return false;
    }
    await recordAudit(
      tx,
      actor,
      'refused' in why
        ? { action: 'video_upload.refused', targetId: id, details: { reason: why.refused } }
        : { action: 'video_upload.cancelled', targetId: id, details: {} },
    );
    return true;
  });
}
