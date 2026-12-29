import { createHash, randomBytes } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { type Transaction } from '../audit.js';
import { stillOpen } from '../courses/access.js';
import { type LearningEvent } from '../courses/events.js';
import { holdAttempt } from '../courses/items/total.js';
import { playsAnother, replacedDuring, STARTED_OVER } from '../courses/played-file.js';
import { rowsOf } from '../courses/raw.js';
import { type Database } from '../sign-in.js';
import {
  FILE_OF_ATTEMPT,
  WATCHABLE_IN_ATTEMPT,
  WATCHABLE_IN_COURSE,
  watchableInItem,
} from './watchable.js';

/** Long enough to watch with pauses; each range request is checked anyway, so this only bounds a leaked address. */
const LIFETIME_SECONDS = sql`least(greatest(2 * v.duration_seconds, 1800), 14400)`;

export const tokenHashOf = (token: string): string =>
  createHash('sha256').update(token).digest('hex');

export interface PlaybackRequest {
  organisationId: string;
  userId: string;
  attemptId: string;
  launchId: string;
}

/**
 * `no_file`: the course or item plays an address, not an uploaded file. `item_not_found`: the item
 * was taken out of the course.
 */
export type PlaybackRefusal =
  | 'not_found'
  | 'item_not_found'
  | 'not_enrolled'
  | 'not_published'
  | 'deactivated'
  | 'access_ended'
  | 'superseded'
  | 'no_file';

export type PlaybackResult =
  | ({
      status: 'granted';
      token: string;
      expiresAt: Date;
      /** That the attempt starts over, when its file was replaced. */
      events: LearningEvent[];
    } & Omit<Granted, 'expiresAt'>)
  | { status: PlaybackRefusal };

const MAY_WATCH = sql`e.id = a.enrolment_id and e.organisation_id = a.organisation_id
  and ${WATCHABLE_IN_ATTEMPT}`;

interface Granted {
  videoId: string;
  expiresAt: string;
  expiresInSeconds: number;
  contentType: string;
  /** The languages it has captions in. */
  captions: string[];
}

/**
 * The course and then the attempt, as a launch holds them: the file is not replaced, and no other
 * address is given, between this look at the file and what is written about it.
 */
async function holdPlayed(tx: Transaction, request: PlaybackRequest): Promise<void> {
  const { organisationId, userId, attemptId } = request;
  const [mine] = await rowsOf<{ id: string }>(
    tx,
    sql`select c.id::text as "id" from courses c
        where c.id = (select e.course_id from attempts a join enrolments e on e.id = a.enrolment_id
          where a.id = ${attemptId} and a.organisation_id = ${organisationId}
            and e.user_id = ${userId})
        for share`,
  );
  if (mine) {
    await holdAttempt(tx, sql`${attemptId}::uuid`);
  }
}

/** A new address for the attempt's file, for the player of the attempt's current launch. */
export const grantPlayback = (db: Database, request: PlaybackRequest): Promise<PlaybackResult> =>
  db.transaction(async (tx) => {
    await holdPlayed(tx, request);
    return grant(tx, request);
  });

async function grant(db: Transaction, request: PlaybackRequest): Promise<PlaybackResult> {
  const token = randomBytes(32).toString('base64url');
  const [granted] = await rowsOf<Granted>(
    db,
    sql`insert into video_playback_grants (token_hash, organisation_id, attempt_id, video_id, expires_at)
        select ${tokenHashOf(token)}, a.organisation_id, a.id, v.id,
               now() + make_interval(secs => ${LIFETIME_SECONDS})
        from attempts a, enrolments e, courses c, users u, videos v
        where a.id = ${request.attemptId} and a.organisation_id = ${request.organisationId}
          and a.state->>'launchId' = ${request.launchId}::text
          and e.user_id = ${request.userId} and ${MAY_WATCH}
        returning video_id::text as "videoId",
          to_char(expires_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as "expiresAt",
          floor(extract(epoch from expires_at - now()))::int as "expiresInSeconds",
          (select content_type from videos where id = video_id) as "contentType",
          array(select t.language from video_captions t
            where t.video_id = video_playback_grants.video_id order by t.language) as "captions"`,
  );
  if (granted) {
    const events = await startOverInAnotherFile(db, request, granted.videoId);
    const expiresAt = new Date(granted.expiresAt);
    return { ...granted, status: 'granted', token, expiresAt, events };
  }
  return { status: await whyNoPlayback(db, request) };
}

/** The file was replaced while the player was open: nothing of the old one means anything now. */
async function startOverInAnotherFile(
  db: Transaction,
  request: PlaybackRequest,
  videoId: string,
): Promise<LearningEvent[]> {
  const { organisationId, userId, attemptId, launchId } = request;
  const moved = await rowsOf<{ courseId: string }>(
    db,
    sql`update attempts
        set state = ${STARTED_OVER} || ${replacedDuring(launchId)}
          || jsonb_build_object('videoId', ${videoId}::text)
        from enrolments e
        where attempts.id = ${attemptId} and e.id = attempts.enrolment_id
          and attempts.state->>'launchId' = ${launchId}::text
          and ${playsAnother(sql`${videoId}::text`)}
        returning e.course_id::text as "courseId"`,
  );
  return moved.map(({ courseId }) => ({
    type: 'video_replaced',
    organisationId,
    userId,
    courseId,
    attemptId,
  }));
}

interface Standing {
  removed: boolean;
  published: boolean;
  active: boolean;
  open: boolean;
  current: boolean;
  there: boolean;
  file: boolean;
}

async function whyNoPlayback(db: Database, request: PlaybackRequest): Promise<PlaybackRefusal> {
  const [found] = await rowsOf<Standing>(
    db,
    sql`select e.removed_at is not null as "removed", c.published as "published",
               u.status = 'active' as "active", ${stillOpen()} as "open",
               coalesce(a.state->>'launchId' = ${request.launchId}::text, false) as "current",
               a.item_id is null or exists (select 1 from course_items i
                 where i.id = a.item_id and i.removed_at is null) as "there",
               ${FILE_OF_ATTEMPT} is not null as "file"
        from attempts a
        join enrolments e on e.id = a.enrolment_id
        join courses c on c.id = e.course_id
        join users u on u.id = e.user_id
        where a.id = ${request.attemptId} and a.organisation_id = ${request.organisationId}
          and e.user_id = ${request.userId}`,
  );
  if (!found) {
    return 'not_found';
  }
  const order: [boolean, PlaybackRefusal][] = [
    [found.removed, 'not_enrolled'],
    [!found.active, 'deactivated'],
    [!found.published, 'not_published'],
    [!found.open, 'access_ended'],
    [!found.there, 'item_not_found'],
    [!found.file, 'no_file'],
    [!found.current, 'superseded'],
  ];
  return order.find(([refused]) => refused)?.[1] ?? 'not_found';
}

export interface MediaFile {
  userId: string;
  storageKey: string;
  byteSize: number;
  contentType: string;
}

const MEDIA_FILE = sql`u.id::text as "userId", v.storage_key as "storageKey",
  v.byte_size::float8 as "byteSize", v.content_type as "contentType"`;

const toMediaFile = (file: MediaFile | undefined): MediaFile | undefined =>
  file && { ...file, byteSize: Number(file.byteSize) };

/** The file a token may load right now, or nothing: one statement for each range request. */
export async function mediaFor(db: Database, token: string): Promise<MediaFile | undefined> {
  const [file] = await rowsOf<MediaFile>(
    db,
    sql`select ${MEDIA_FILE}
        from video_playback_grants g, attempts a, enrolments e, courses c, users u, videos v
        where g.token_hash = ${tokenHashOf(token)} and g.expires_at > now()
          and a.id = g.attempt_id and a.organisation_id = g.organisation_id
          and v.id = g.video_id and ${MAY_WATCH}`,
  );
  return toMediaFile(file);
}

export interface PreviewRequest {
  organisationId: string;
  userId: string;
  courseId: string;
  /** Left out for the video that is the whole course. */
  itemId?: string;
}

/** The file a picture of the video is drawn from, for whoever may watch it. It starts no attempt. */
export async function previewFor(
  db: Database,
  { organisationId, userId, courseId, itemId }: PreviewRequest,
): Promise<MediaFile | undefined> {
  const watchable = itemId ? watchableInItem(sql`${itemId}::uuid`) : WATCHABLE_IN_COURSE;
  const [file] = await rowsOf<MediaFile>(
    db,
    sql`select ${MEDIA_FILE}
        from enrolments e, courses c, users u, videos v
        where e.course_id = ${courseId} and e.user_id = ${userId}
          and e.organisation_id = ${organisationId} and ${watchable}`,
  );
  return toMediaFile(file);
}
