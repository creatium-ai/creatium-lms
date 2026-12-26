import { sql, type SQL } from 'drizzle-orm';

// The uploaded file an attempt plays, as its launch or the last address of its player left it.
const PLAYED = sql`attempts.state->>'videoId'`;

/** Whether the attempt plays another video than `file`, which is null for one at an address. */
export const playsAnother = (file: SQL): SQL => sql`${PLAYED} is distinct from ${file}`;

/**
 * The state of an attempt whose video was replaced: a place or a part of the old one means nothing
 * in the new one. The time spent so far is kept apart, so none of it counts there again.
 */
export const STARTED_OVER: SQL = sql`(attempts.state - 'positionSeconds' - 'seen' - 'videoId'
  || jsonb_build_object('spentBefore', attempts.time_spent_seconds))`;

/** What to add to it when its launch goes on: that this launch has shown an older file. */
export const replacedDuring = (launchId: string): SQL =>
  sql`jsonb_build_object('replacedDuring', ${launchId}::text)`;

/** Whether the attempt has had one file only since `launchId` started. */
export const hasOneFileSince = (launchId: string): SQL =>
  sql`attempts.state->>'replacedDuring' is distinct from ${launchId}::text`;

/** What of the whole time spent on an attempt, `total`, was spent on the video it plays now. */
export const spentOnThis = (total: SQL): SQL =>
  sql`(${total} - coalesce((attempts.state->>'spentBefore')::float8, 0))`;

/**
 * What counts of `seconds`: nothing while the attempt plays a file its course or item no longer has. A
 * player that is open shows the old one until it asks for its next address.
 */
export const whilePlaying = (file: SQL, seconds: SQL): SQL =>
  sql`(case when ${playsAnother(file)} then 0 else ${seconds} end)`;
