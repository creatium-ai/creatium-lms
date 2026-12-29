import { openOrganisation } from '../company-access.js';
import { NEVER_BEGUN } from './begun.js';
import { and, eq, inArray, lt, sql } from 'drizzle-orm';
import { rowsOf } from '../courses/raw.js';
import * as schema from '../schema.js';
import { type Database } from '../sign-in.js';
import { isInUse } from './in-use.js';
import { UPLOAD_IDLE } from './states.js';

const { videoPlaybackGrants, videos } = schema;

export interface VideoGarbage {
  id: string;
  organisationId: string;
  storageKey: string;
  storageUploadId: string | null;
}

/**
 * Marks up to `limit` rows whose files are not wanted and returns them: uploads past their
 * time, files no course and no item plays, and rows an earlier sweep marked but could not finish. Nothing
 * is held open while storage is asked to delete. A file is left alone for its first minutes:
 * it may have become a course's while this statement was looking. So is one that may still be
 * written: see `endUploadsOf`, the only one to set a time further away than an upload has.
 * The earliest time is taken first, so `postponeVideoGarbage` puts a row behind the others.
 */
export function claimVideoGarbage(db: Database, limit = 50): Promise<VideoGarbage[]> {
  return rowsOf<VideoGarbage>(
    db,
    sql`update videos set state = 'deleting'
        where id in (
          select id from videos
          where exists (select 1 from organisations o where o.id = videos.organisation_id and o.closed_at is null)
          and ((state in ('uploading', 'completing') and expires_at < now())
             or ${NEVER_BEGUN}
             or (state = 'ready' and ready_at < now() - interval '5 minutes'
               and not ${isInUse(sql`videos.id`)})
             or (state = 'deleting' and expires_at <= now() + ${UPLOAD_IDLE}))
          order by expires_at, created_at
          limit ${limit}
          for update skip locked)
        returning id::text as "id", organisation_id::text as "organisationId",
          storage_key as "storageKey", storage_upload_id as "storageUploadId"`,
  );
}

/**
 * Puts one that could not be removed behind the others, so it never keeps them waiting. No other
 * row the sweep may take has a later time than a whole upload from now.
 */
export async function postponeVideoGarbage(db: Database, id: string): Promise<void> {
  await db
    .update(videos)
    .set({ expiresAt: sql`now() + ${UPLOAD_IDLE}` })
    .where(
      and(eq(videos.id, id), eq(videos.state, 'deleting'), openOrganisation(videos.organisationId)),
    );
}

/** Whether there is a row for a file. Without one, nothing would ever remove what storage has of it. */
export const isVideoKnown = async (db: Database, id: string): Promise<boolean> =>
  (await db.$count(videos, eq(videos.id, id))) > 0;

/** After storage has let go of their files. A row no longer marked is left alone. */
export async function forgetVideos(db: Database, ids: readonly string[]): Promise<void> {
  if (ids.length === 0) {
    return;
  }
  await db
    .delete(videos)
    .where(
      and(
        inArray(videos.id, [...ids]),
        eq(videos.state, 'deleting'),
        openOrganisation(videos.organisationId),
      ),
    );
}

/** Which of these storage upload ids a row still knows. */
export async function knownStorageUploads(
  db: Database,
  storageUploadIds: readonly string[],
): Promise<Set<string>> {
  if (storageUploadIds.length === 0) {
    return new Set();
  }
  const rows = await db
    .select({ id: videos.storageUploadId })
    .from(videos)
    .where(inArray(videos.storageUploadId, [...storageUploadIds]));
  return new Set(rows.map((row) => row.id as string));
}

// Even an upload that never acquired a database row belongs to the company in its key.
export async function closedVideoOwner(db: Database, key: string): Promise<boolean> {
  const owner = key.split('/')[1];
  const { organisations } = schema;
  const [row] = await db
    .select({ closedAt: organisations.closedAt })
    .from(organisations)
    .where(eq(sql`${organisations.id}::text`, owner));
  return !!row?.closedAt;
}

export async function forgetExpiredGrants(db: Database): Promise<number> {
  const gone = await db
    .delete(videoPlaybackGrants)
    .where(
      and(
        lt(videoPlaybackGrants.expiresAt, sql`now()`),
        openOrganisation(videoPlaybackGrants.organisationId),
      ),
    )
    .returning({ hash: videoPlaybackGrants.tokenHash });
  return gone.length;
}
