import { sql, type SQL } from 'drizzle-orm';

/** What an attempt is at: the course itself, or one item of it. `row` holds its kind and rule. */
export interface Content {
  row: SQL;
  /** Its uploaded file; an item never has one. */
  file: SQL;
  tables: SQL;
  isIt: SQL;
  isThere: SQL;
}

export const THE_COURSE: Content = {
  row: sql`c`,
  file: sql`c.video_id::text`,
  tables: sql`courses c`,
  isIt: sql`c.id = e.course_id and attempts.item_id is null`,
  isThere: sql`c.published`,
};
export const AN_ITEM: Content = {
  row: sql`i`,
  file: sql`null::text`,
  tables: sql`courses c, course_items i`,
  isIt: sql`c.id = e.course_id and i.id = attempts.item_id`,
  isThere: sql`(c.published and i.removed_at is null)`,
};
