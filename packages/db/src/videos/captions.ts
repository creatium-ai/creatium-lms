import { and, eq, sql, type SQL } from 'drizzle-orm';
import { type PgColumn } from 'drizzle-orm/pg-core';
import { recordAudit, type AuditActor, type Transaction } from '../audit.js';
import { holdCompanyStorage } from '../company-storage.js';
import { isDeleted, notDeleted } from '../courses/not-deleted.js';
import { opensLater } from '../courses/items/in-order.js';
import { rowsOf } from '../courses/raw.js';
import * as schema from '../schema.js';
import { type Database } from '../sign-in.js';
import { sinceSeen, type CaptionsAsked } from './captions-seen.js';
import { WATCHABLE } from './watchable.js';

const { courseItems, courses, videoCaptions, videos } = schema;
export const { MAX_STORED_CAPTIONS } = schema;

/** One video of one organisation. */
export interface VideoOf {
  organisationId: string;
  videoId: string;
}

export interface NewCaptions extends CaptionsAsked {
  vtt: string;
}

/** `too_many`: it has captions in as many languages as it can. */
export type SaveCaptionsResult = 'saved' | 'not_found' | 'too_many';

/** Whether one of these courses plays it, as the whole of it or in a lesson. */
const isPlayedBy = (video: PgColumn, which: SQL) =>
  sql`exists (select 1 from ${courses} where ${which} and (${courses.videoId} = ${video}
    or exists (select 1 from ${courseItems}
      where ${courseItems.courseId} = ${courses.id} and ${courseItems.videoId} = ${video})))`;

/** A copy plays the same file, so the captions are out of reach only when each of them is deleted. */
const canBeFound = (video: PgColumn) =>
  sql`(${isPlayedBy(video, notDeleted)} or not ${isPlayedBy(video, isDeleted)})`;

const readyVideo = ({ organisationId, videoId }: VideoOf) =>
  and(
    eq(videos.id, videoId),
    eq(videos.organisationId, organisationId),
    eq(videos.state, 'ready'),
    canBeFound(videos.id),
  );

/** The uploaded file's probed length, only where its captions may be managed. */
export async function captionVideoDuration(
  db: Database,
  video: VideoOf,
): Promise<number | undefined> {
  const [found] = await db
    .select({ seconds: videos.durationSeconds })
    .from(videos)
    .where(readyVideo(video));
  return found?.seconds ?? undefined;
}

async function languagesOf(db: Database | Transaction, videoId: string): Promise<string[]> {
  const { language } = videoCaptions;
  const rows = await db
    .select({ language })
    .from(videoCaptions)
    .where(eq(videoCaptions.videoId, videoId))
    .orderBy(language);
  return rows.map((row) => row.language);
}

/** Read only the per-language save times in the same snapshot as the grant or preview. */
export const captionTimes = (videoId: SQL) => sql<Record<string, string>>`(
  select coalesce(jsonb_object_agg(t.language,
    to_char(t.updated_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')), '{}'::jsonb)
  from video_captions t where t.video_id = ${videoId})`;

export async function listCaptionTimes(db: Database, video: VideoOf) {
  const [found] = await db
    .select({ times: captionTimes(sql`${videos.id}`) })
    .from(videos)
    .where(readyVideo(video));
  return found?.times;
}

/** The languages a video has captions in. Undefined when the organisation has no such video. */
export async function listCaptions(db: Database, video: VideoOf): Promise<string[] | undefined> {
  const times = await listCaptionTimes(db, video);
  return times && Object.keys(times).sort();
}

/** Held to the end, so that two changes of one video count its languages one after the other. */
async function holdVideo(tx: Transaction, video: VideoOf): Promise<boolean> {
  const held = await tx
    .select({ id: videos.id })
    .from(videos)
    .where(readyVideo(video))
    .for('update');
  return held.length > 0;
}

/** Adds the captions of one language, or puts them in place of those it has. `moved`: not as seen. */
export function saveCaptions(
  db: Database,
  actor: AuditActor,
  { vtt, ...asked }: NewCaptions,
  most: number,
): Promise<SaveCaptionsResult | 'moved'> {
  const { organisationId } = actor;
  const { videoId, language } = asked;
  return db.transaction(async (tx) => {
    if (!(await holdVideo(tx, { organisationId, videoId }))) {
      return 'not_found';
    }
    const standing = await sinceSeen(tx, asked, vtt);
    if (standing !== 'as_seen') {
      return standing === 'done' ? 'saved' : 'moved';
    }
    const languages = await languagesOf(tx, videoId);
    const isThere = languages.includes(language);
    if (!isThere && languages.length >= most) {
      return 'too_many';
    }
    await holdCompanyStorage(tx, organisationId, Buffer.byteLength(vtt), { videoId, language });
    await tx
      .insert(videoCaptions)
      .values({ videoId, organisationId, language, vtt })
      .onConflictDoUpdate({
        target: [videoCaptions.videoId, videoCaptions.language],
        // A later time than the last, also when both are saved in one moment: it says which was seen.
        set: {
          vtt,
          updatedAt: sql`greatest(now(), ${videoCaptions.updatedAt} + interval '1 millisecond')`,
        },
      });
    await recordAudit(tx, actor, {
      action: isThere ? 'video_captions.replaced' : 'video_captions.added',
      targetId: videoId,
      details: { language },
    });
    return 'saved';
  });
}

/** False when there were none in that language, or no such video. `moved`: not as seen. */
export function removeCaptions(
  db: Database,
  actor: AuditActor,
  asked: CaptionsAsked,
): Promise<boolean | 'moved'> {
  const { videoId, language } = asked;
  return db.transaction(async (tx) => {
    if (!(await holdVideo(tx, { organisationId: actor.organisationId, videoId }))) {
      return false;
    }
    const standing = await sinceSeen(tx, asked, null);
    if (standing !== 'as_seen') {
      return standing === 'done' || 'moved';
    }
    const removed = await tx
      .delete(videoCaptions)
      .where(
        and(
          eq(videoCaptions.videoId, videoId),
          eq(videoCaptions.organisationId, actor.organisationId),
          eq(videoCaptions.language, language),
          canBeFound(videoCaptions.videoId),
        ),
      )
      .returning({ language: videoCaptions.language });
    if (removed.length === 0) {
      return false;
    }
    await recordAudit(tx, actor, {
      action: 'video_captions.removed',
      targetId: videoId,
      details: { language },
    });
    return true;
  });
}

export interface CaptionsRequest extends VideoOf {
  userId: string;
  language: string;
  /** Only as a part of this course. */
  courseId?: string;
}

/** For whoever may watch the video right now, by the same rule as the video itself. */
export async function captionsFor(
  db: Database,
  { organisationId, userId, videoId, language, courseId: only }: CaptionsRequest,
): Promise<string | undefined> {
  type Place = { courseId: string; itemId: string | null };
  return db.transaction(
    async (tx) => {
      const [found] = await rowsOf<{ vtt: string; places: Place[] }>(
        tx,
        sql`select t.vtt, json_agg(w order by w."itemId" nulls first) as places
          from video_captions t, enrolments e, users u, videos v, lateral (${WATCHABLE}) w
          where t.video_id = ${videoId} and t.organisation_id = ${organisationId}
            and t.language = ${language} and v.id = t.video_id
            and e.user_id = ${userId} and e.organisation_id = ${organisationId}
            and ${only === undefined ? sql`true` : sql`e.course_id = ${only}`}
          group by t.video_id, t.language`,
      );
      for (const { courseId, itemId } of found?.places ?? []) {
        if (
          !itemId ||
          !(await opensLater(tx, { organisationId, userId, courseId, itemId }, true))
        ) {
          return found.vtt;
        }
      }
      return undefined;
    },
    { isolationLevel: 'repeatable read', accessMode: 'read only' },
  );
}
