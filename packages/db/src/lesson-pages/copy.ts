import { sql } from 'drizzle-orm';
import { type Transaction } from '../audit.js';
import { rowsOf } from '../courses/raw.js';

/** The same words under a new id. The pictures are the organisation's, so both show the same ones. */
export async function copyPage(tx: Transaction, pageId: string): Promise<string> {
  const [copy] = await rowsOf<{ id: string }>(
    tx,
    sql`insert into lesson_pages (organisation_id, doc, picture_ids)
        select organisation_id, doc, picture_ids from lesson_pages where id = ${pageId}
        returning id::text as "id"`,
  );
  return copy.id;
}
