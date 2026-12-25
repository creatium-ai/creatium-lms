import { sql } from 'drizzle-orm';
import { openOrganisation } from '../company-access.js';
import { rowsOf } from '../courses/raw.js';
import { type Database } from '../sign-in.js';

const KEPT = sql`interval '30 days'`;

const removed = async (db: Database, statement: ReturnType<typeof sql>): Promise<number> =>
  (await rowsOf<{ id: string }>(db, statement)).length;

/**
 * Deletes pages that no lesson names, and then pictures that no page has. A page is written before
 * its lesson is saved, and a picture before its page is, so both are left alone for a month.
 */
export async function sweepPages(db: Database): Promise<{ pages: number; pictures: number }> {
  const pages = await removed(
    db,
    sql`delete from lesson_pages p
        where p.updated_at < now() - ${KEPT} and ${openOrganisation(sql`p.organisation_id`)}
          and not exists (select 1 from course_items i where i.page_id = p.id)
          and not exists (select 1 from library_items l where l.page_id = p.id)
        returning p.id::text as "id"`,
  );
  const pictures = await removed(
    db,
    sql`delete from lesson_pictures f
        where f.created_at < now() - ${KEPT} and ${openOrganisation(sql`f.organisation_id`)}
          and not exists (
            select 1 from lesson_pages p
            where p.organisation_id = f.organisation_id and f.id = any(p.picture_ids))
        returning f.id::text as "id"`,
  );
  return { pages, pictures };
}
