import { createHash, randomBytes } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { stillOpen } from '../courses/access.js';
import { type LearningEvent } from '../courses/events.js';
import { playsAnother, STARTED_OVER } from '../courses/played-file.js';
import { rowsOf } from '../courses/raw.js';
import { type Database } from '../sign-in.js';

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

/** `no_file`: the course plays an address, not an uploaded file. */
export type PlaybackRefusal =
  | 'not_found'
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

// Who may watch, written once for granting and for every range request. A finished attempt may
// watch again: rewatching is allowed, only reports stop counting.
const WATCHABLE = sql`e.removed_at is null and ${stillOpen()}
  and c.id = e.course_id and c.published and c.kind = 'video'
  and u.id = e.user_id and u.organisation_id = e.organisation_id and u.status = 'active'
  and exists (select 1 from organisations o where o.id = e.organisation_id and o.closed_at is null)
  and v.id = c.video_id and v.state = 'ready'`;
const MAY_WATCH = sql`e.id = a.enrolment_id and e.organisation_id = a.organisation_id
  and ${WATCHABLE}`;

interface Granted {
  videoId: string;
  expiresAt: string;
  expiresInSeconds: number;
  contentType: string;
}

/** A new address for the attempt's file, for the player of the attempt's current launch. */
export async function grantPlayback(
  db: Database,
  request: PlaybackRequest,
): Promise<PlaybackResult> {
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
          (select content_type from videos where id = video_id) as "contentType"`,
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
  db: Database,
  request: PlaybackRequest,
  videoId: string,
): Promise<LearningEvent[]> {
  const { organisationId, userId, attemptId, launchId } = request;
  const moved = await rowsOf<{ courseId: string }>(
    db,
    sql`update attempts
        set state = ${STARTED_OVER} || jsonb_build_object('videoId', ${videoId}::text)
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
  file: boolean;
}

async function whyNoPlayback(db: Database, request: PlaybackRequest): Promise<PlaybackRefusal> {
  const [found] = await rowsOf<Standing>(
    db,
    sql`select e.removed_at is not null as "removed", c.published as "published",
               u.status = 'active' as "active", ${stillOpen()} as "open",
               coalesce(a.state->>'launchId' = ${request.launchId}::text, false) as "current",
               c.video_id is not null as "file"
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
}

/** The file a picture of the video is drawn from, for whoever may watch it. It starts no attempt. */
export async function previewFor(
  db: Database,
  { organisationId, userId, courseId }: PreviewRequest,
): Promise<MediaFile | undefined> {
  const [file] = await rowsOf<MediaFile>(
    db,
    sql`select ${MEDIA_FILE}
        from enrolments e, courses c, users u, videos v
        where e.course_id = ${courseId} and e.user_id = ${userId}
          and e.organisation_id = ${organisationId} and ${WATCHABLE}`,
  );
  return toMediaFile(file);
}
