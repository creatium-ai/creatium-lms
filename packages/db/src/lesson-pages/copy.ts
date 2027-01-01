import { eq, sql } from 'drizzle-orm';
import { type Transaction } from '../audit.js';
import { rowsOf } from '../courses/raw.js';
import { lessonPageVersions } from '../schema.js';
import { holdPages } from './hold.js';
import { finishVersion, pruneVersions } from './versions.js';

/**
 * The same words under a new id. The pictures are the organisation's, so both show the same ones.
 * The page is held already: it must not change between the two looks at it.
 */
async function copyHeld(tx: Transaction, pageId: string): Promise<string> {
  // Held, so the sweep takes none of them away before the copy is there to be found.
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

/** A copy of each of these pages, in the same order. All are held before the first is copied. */
export async function copyPages(tx: Transaction, pageIds: readonly string[]): Promise<string[]> {
  await holdPages(tx, pageIds);
  const copies: string[] = [];
  for (const pageId of pageIds) {
    copies.push(await copyHeld(tx, pageId));
  }
  return copies;
}

/** Whether another lesson, another item of the library, or a course as its wiki has this page. */
async function isPageTaken(
  tx: Transaction,
  pageId: string,
  itemId: string | null,
): Promise<boolean> {
  const [row] = await rowsOf<{ taken: boolean }>(
    tx,
    sql`select exists (select from library_items
          where page_id = ${pageId} and id is distinct from ${itemId})
          or exists (select from course_items
          where page_id = ${pageId} and id is distinct from ${itemId})
          or exists (select from course_wikis where page_id = ${pageId})
          as "taken"`,
  );
  return row.taken;
}

/** Both pages are held. Keep the words the item showed, even for a quick edit by the same writer. */
export async function replacePage(
  tx: Transaction,
  itemId: string | null,
  previous: string | null,
  next?: string,
) {
  if (!previous || previous === next || (await isPageTaken(tx, previous, itemId))) {
    return;
  }
  const old = eq(lessonPageVersions.pageId, previous);
  if (!next) {
    await tx.delete(lessonPageVersions).where(old);
    return;
  }
  await finishVersion(tx, previous);
  await tx.update(lessonPageVersions).set({ pageId: next }).where(old);
  await pruneVersions(tx, next);
}

/** A page that a lesson or an item of the library is to have. `itemId` is null for a new one. */
export interface PageWanted {
  pageId: string;
  itemId: string | null;
}

/**
 * The page each of these gets, in the same order: the one it names, or a copy of it when something
 * else has that one, as writing on in one place must not change the other. Undefined, with nothing
 * written, when one of them is gone.
 */
export async function ownPages(
  tx: Transaction,
  wanted: readonly PageWanted[],
  previous: readonly string[] = [],
): Promise<string[] | undefined> {
  // Someone else may be giving one of them to something right now: then this finds it taken.
  const areThere = await holdPages(tx, [...previous, ...wanted.map(({ pageId }) => pageId)]);
  if (!areThere) {
    return undefined;
  }
  const given = new Set<string>();
  const own: string[] = [];
  for (const { pageId, itemId } of wanted) {
    const isShared = given.has(pageId) || (await isPageTaken(tx, pageId, itemId));
    own.push(isShared ? await copyHeld(tx, pageId) : pageId);
    given.add(pageId);
  }
  return own;
}
