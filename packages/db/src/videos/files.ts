import { and, eq, inArray } from 'drizzle-orm';
import { videos } from '../schema.js';
import { type Database } from '../sign-in.js';
import { type VideoRow } from './uploads.js';

/** These files, by id, for answers that describe a course or its items. */
export async function videoFiles(
  db: Database,
  organisationId: string,
  ids: readonly string[],
): Promise<Map<string, VideoRow>> {
  if (ids.length === 0) {
    return new Map();
  }
  const rows = await db
    .select()
    .from(videos)
    .where(and(eq(videos.organisationId, organisationId), inArray(videos.id, [...ids])));
  return new Map(rows.map((row) => [row.id, row]));
}
