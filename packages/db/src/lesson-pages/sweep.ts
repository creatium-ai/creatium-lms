import { sql, type SQL } from 'drizzle-orm';
import { openOrganisation } from '../company-access.js';
import { rowsOf } from '../courses/raw.js';
import { type Database } from '../sign-in.js';

// 30 days in hours: a day is 23 or 25 of them when the clocks change where the database is.
const KEPT = sql`interval '720 hours'`;

/**
 * No page of its company has the picture. The pages are read once for all pictures: asked with
 * `= any(picture_ids)`, each picture would read every page again. A null in a list is no picture.
 */
const isUnused = sql`not exists (
  select 1 from (select organisation_id, unnest(picture_ids) as id from lesson_pages) shown
  where shown.id = f.id and shown.organisation_id = f.organisation_id)`;

/** Holds the old pictures that no page has, but for those someone is putting into one right now. */
export const heldUnused = sql`select f.id::text as "id" from lesson_pictures f
  where f.created_at < now() - ${KEPT} and ${openOrganisation(sql`f.organisation_id`)}
    and ${isUnused}
  for update of f skip locked`;

/** Of the held ones. Looked at again: a page may have been saved with one just before it was held. */
export const removeUnused = (ids: readonly string[]): SQL => sql`delete from lesson_pictures f
  where f.id = any(${sql.param(ids)}::uuid[]) and ${isUnused}
  returning f.id::text as "id"`;

const idsOf = async (db: Database, statement: SQL): Promise<string[]> =>
  (await rowsOf<{ id: string }>(db, statement)).map(({ id }) => id);

const sweepPictures = (db: Database): Promise<number> =>
  db.transaction(async (tx) => {
    const held = await idsOf(tx, heldUnused);
    return held.length === 0 ? 0 : (await idsOf(tx, removeUnused(held))).length;
  });

/**
 * Deletes pages that no lesson names, and then pictures that no page has. A page is written before
 * its lesson is saved, and a picture before its page is, so both are left alone for a month.
 */
export async function sweepPages(db: Database): Promise<{ pages: number; pictures: number }> {
  const pages = await idsOf(
    db,
    sql`delete from lesson_pages p
        where p.updated_at < now() - ${KEPT} and ${openOrganisation(sql`p.organisation_id`)}
          and not exists (select 1 from course_items i where i.page_id = p.id)
          and not exists (select 1 from library_items l where l.page_id = p.id)
        returning p.id::text as "id"`,
  );
  return { pages: pages.length, pictures: await sweepPictures(db) };
}
