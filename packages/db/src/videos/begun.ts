import { and, eq, not, sql } from 'drizzle-orm';
import { videos } from '../schema.js';
import { type Database } from '../sign-in.js';

/**
 * Storage did not answer within five minutes, or the API stopped before it could. Nobody was told
 * of this upload, so nobody can finish or cancel it: it takes no place, and the sweep removes it.
 */
export const NEVER_BEGUN = sql`(${videos.state} = 'uploading' and ${videos.storageUploadId} is null
  and ${videos.createdAt} < now() - interval '5 minutes')`;

export const TAKES_A_PLACE = not(NEVER_BEGUN);

/**
 * Keeps the id storage gave an upload. False when it came too late: the upload was given up
 * meanwhile, so storage must drop what it began.
 */
export async function setStorageUploadId(
  db: Database,
  id: string,
  storageUploadId: string,
): Promise<boolean> {
  const kept = await db
    .update(videos)
    .set({ storageUploadId })
    .where(and(eq(videos.id, id), eq(videos.state, 'uploading'), TAKES_A_PLACE))
    .returning({ id: videos.id });
  return kept.length > 0;
}
