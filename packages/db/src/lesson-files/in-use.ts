import { sql } from 'drizzle-orm';

/** How long a file waits for a lesson once nothing names it, and an upload for its end. */
export const AWAITED_SINCE = sql`(now() - interval '24 hours')`;

/** Whether an item of a course or of the library, archived ones too, has the file `f`. */
export const NAMED = sql`(exists (select 1 from course_items i
    where i.file_id = f.id or i.more_file_ids @> array[f.id])
  or exists (select 1 from library_items l where l.file_id = f.id))`;

/**
 * Select alongside organisations. A file counts once, however many items share it, and until the
 * sweep takes it: an old one that nothing names can still be put in a lesson.
 */
export const lessonFileBytes = sql`(select sum(f.byte_size) from lesson_files f
  where f.organisation_id = organisations.id and f.state in ('storing', 'ready'))`;
