import { sql } from 'drizzle-orm';
import { type Transaction } from '../audit.js';
import { opensLater } from '../courses/items/in-order.js';
import { rowsOf } from '../courses/raw.js';
import { type Database } from '../sign-in.js';
import { MEDIA_FILE, type MediaFile, toMediaFile } from './playback.js';
import { WATCHABLE_IN_COURSE, watchableInItem } from './watchable.js';

export interface PreviewRequest {
  organisationId: string;
  userId: string;
  courseId: string;
  /** Left out for the video that is the whole course. */
  itemId?: string;
}

/** The file a picture of the video is drawn from, for whoever may watch it. It starts no attempt. */
export const previewFor = (db: Database, request: PreviewRequest): Promise<MediaFile | undefined> =>
  db.transaction((tx) => findPreview(tx, request));

async function findPreview(
  tx: Transaction,
  { organisationId, userId, courseId, itemId }: PreviewRequest,
): Promise<MediaFile | undefined> {
  const watchable = itemId ? watchableInItem(sql`${itemId}::uuid`) : WATCHABLE_IN_COURSE;
  const [found] = await rowsOf<MediaFile & { isInOrder: boolean }>(
    tx,
    sql`select ${MEDIA_FILE}, c.in_order as "isInOrder"
        from enrolments e, courses c, users u, videos v
        where e.course_id = ${courseId} and e.user_id = ${userId}
          and e.organisation_id = ${organisationId} and ${watchable}`,
  );
  if (!found) {
    return undefined;
  }
  const { isInOrder, ...file } = found;
  const request = { organisationId, userId, courseId };
  const waits = itemId && isInOrder && (await opensLater(tx, { ...request, itemId }, isInOrder));
  return waits ? undefined : toMediaFile(file);
}
