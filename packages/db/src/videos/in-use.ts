import { sql, type SQL } from 'drizzle-orm';

/**
 * Whether a course or an item of one plays this file. Several can, so it is kept, and counted
 * once, until the last of them lets it go.
 */
export const isInUse = (videoId: SQL): SQL => sql`(
  exists (select 1 from courses where courses.video_id = ${videoId})
  or exists (select 1 from course_items where course_items.video_id = ${videoId}))`;
