import { sql, type SQL } from 'drizzle-orm';
import { openOrganisation } from '../company-access.js';
import { rowsOf } from '../courses/raw.js';
import { type Database } from '../sign-in.js';
import { sweepVersions } from './versions.js';

// 30 days in hours: a day is 23 or 25 of them when the clocks change where the database is.
const KEPT = sql`interval '720 hours'`;

/**
 * What nothing uses, in two steps. `held` holds it, but for what someone is putting to use right
 * now: a delete that waited for them would not look again, and could wait for them while they wait
 * for it. `remove` looks again: something may have come into use just before it was held.
 */
interface Unused {
  held: SQL;
  remove: (ids: readonly string[]) => SQL;
}

const isUnnamed = sql`not exists (select 1 from course_items i where i.page_id = p.id)
  and not exists (select 1 from library_items l where l.page_id = p.id)
  and not exists (select 1 from course_wikis w where w.page_id = p.id)`;

const unusedPages: Unused = {
  held: sql`select p.id::text as "id" from lesson_pages p
    where p.updated_at < now() - ${KEPT} and ${openOrganisation(sql`p.organisation_id`)}
      and ${isUnnamed}
    for update of p skip locked`,
  remove: (ids) => sql`delete from lesson_pages p
    where p.id = any(${sql.param(ids)}::uuid[]) and ${isUnnamed}
    returning p.id::text as "id"`,
};

/**
 * No page of its company has the picture. The pages are read once for all pictures: asked with
 * `= any(picture_ids)`, each picture would read every page again. A null in a list is no picture.
 */
const isOnNoPage = sql`not exists (
  select 1 from (select organisation_id, unnest(picture_ids) as id from lesson_pages
    union all select organisation_id, unnest(picture_ids) from lesson_page_versions) shown
  where shown.id = f.id and shown.organisation_id = f.organisation_id)`;

export const unusedPictures: Unused = {
  held: sql`select f.id::text as "id" from lesson_pictures f
    where f.created_at < now() - ${KEPT} and ${openOrganisation(sql`f.organisation_id`)}
      and ${isOnNoPage}
    for update of f skip locked`,
  remove: (ids) => sql`delete from lesson_pictures f
    where f.id = any(${sql.param(ids)}::uuid[]) and ${isOnNoPage}
    returning f.id::text as "id"`,
};

const idsOf = async (db: Database, statement: SQL): Promise<string[]> =>
  (await rowsOf<{ id: string }>(db, statement)).map(({ id }) => id);

/** Gives how many are gone. */
const sweep = (db: Database, { held, remove }: Unused): Promise<number> =>
  db.transaction(async (tx) => {
    const ids = await idsOf(tx, held);
    return ids.length === 0 ? 0 : (await idsOf(tx, remove(ids))).length;
  });

/**
 * Deletes pages that no lesson and no course names, and then pictures that no page has. A page is
 * written before its lesson is saved, and a picture before its page is, so both are left alone for
 * a month.
 * Reports the page count after that transaction commits, before versions and pictures are swept.
 */
export async function sweepPages(
  db: Database,
  onPagesRemoved?: (pages: number) => void,
): Promise<{ pages: number; pictures: number }> {
  const pages = await sweep(db, unusedPages);
  onPagesRemoved?.(pages);
  await sweepVersions(db);
  return { pages, pictures: await sweep(db, unusedPictures) };
}
