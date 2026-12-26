import { sql } from 'drizzle-orm';

/** How long a file waits for the lesson it was uploaded for, and an upload for its end. */
export const AWAITED_SINCE = sql`(now() - interval '24 hours')`;

/** Whether an item of a course or of the library, archived ones too, has the file `f`. */
export const NAMED = sql`(exists (select 1 from course_items i where i.file_id = f.id)
  or exists (select 1 from library_items l where l.file_id = f.id))`;

/** Select alongside organisations. A file counts once, however many items share it. */
export const lessonFileBytes = sql`(select sum(f.byte_size) from lesson_files f
  where f.organisation_id = organisations.id and (
    (f.state = 'ready' and (f.ready_at >= ${AWAITED_SINCE} or ${NAMED}))
    or (f.state = 'storing' and f.created_at >= ${AWAITED_SINCE})))`;
