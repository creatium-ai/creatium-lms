import { sql } from 'drizzle-orm';
import { type Transaction } from '../audit.js';
import { rowsOf } from '../courses/raw.js';

/** The same words under a new id. The pictures are the organisation's, so both show the same ones. */
export async function copyPage(tx: Transaction, pageId: string): Promise<string> {
  // Held first, so the sweep takes none of them away: the page can be saved without one before its
  // copy is there to be found.
  await tx.execute(sql`select from lesson_pictures
    where id = any(select unnest(picture_ids) from lesson_pages where id = ${pageId})
    for key share`);
  const [copy] = await rowsOf<{ id: string }>(
    tx,
    sql`insert into lesson_pages (organisation_id, doc, picture_ids)
        select organisation_id, doc, picture_ids from lesson_pages where id = ${pageId}
        returning id::text as "id"`,
  );
  return copy.id;
}

/** Whether another lesson of a course, or an item of the library, has this page. */
export async function isPageTaken(
  tx: Transaction,
  pageId: string,
  itemId: string,
): Promise<boolean> {
  const [row] = await rowsOf<{ taken: boolean }>(
    tx,
    sql`select exists (select from library_items where page_id = ${pageId})
          or exists (select from course_items where page_id = ${pageId} and id <> ${itemId})
          as "taken"`,
  );
  return row.taken;
}
