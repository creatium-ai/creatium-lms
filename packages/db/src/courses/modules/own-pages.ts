import { eq, inArray, sql } from 'drizzle-orm';
import { type Transaction } from '../../audit.js';
import { courseItems, lessonPageVersions } from '../../schema.js';
import { finishVersion, pruneVersions } from '../../lesson-pages/versions.js';
import { isPageTaken, ownPages } from '../../lesson-pages/copy.js';
import { rowsOf } from '../raw.js';
import { type ModulePlan, type PlacedItem } from './plan.js';

/** A live edit gives the same lesson a new page. Move the history so the old page can be swept. */
async function replace(tx: Transaction, previous: string, next?: string) {
  const old = eq(lessonPageVersions.pageId, previous);
  if (!next) {
    await tx.delete(lessonPageVersions).where(old);
    return;
  }
  const merged = await rowsOf(
    tx,
    sql`delete from lesson_page_versions n
    using lesson_page_versions o, lesson_pages p
    where n.page_id = ${next} and o.page_id = ${previous} and p.id = n.page_id
      and n.kept_at is null and o.kept_at is null and n.author_id = o.author_id
      and n.written_at >= o.written_at and p.updated_at < o.written_at + interval '30 minutes'
      and not exists (select from lesson_page_versions where page_id = n.page_id and kept_at is not null)
    returning n.id`,
  );
  if (!merged.length) {
    await finishVersion(tx, previous);
  }
  await tx.update(lessonPageVersions).set({ pageId: next }).where(old);
  await pruneVersions(tx, next);
}

/**
 * Each item with a page of its own. One that names the page of something else, such as an item of
 * the library, gets a copy: writing on in one place must not change the other. Undefined when one
 * of the pages is gone.
 */
export async function withOwnPages(
  tx: Transaction,
  plan: ModulePlan,
): Promise<ModulePlan | undefined> {
  const { added, changed, removed } = plan.items;
  const wanted = [...changed, ...added].flatMap(({ id, pageId }) =>
    pageId ? [{ pageId, itemId: id }] : [],
  );
  const touched = [...removed, ...changed.map(({ id }) => id)];
  const before = await tx
    .select({ id: courseItems.id, pageId: courseItems.pageId })
    .from(courseItems)
    .where(inArray(courseItems.id, touched));
  const pages = await ownPages(
    tx,
    wanted,
    before.flatMap(({ pageId }) => pageId ?? []),
  );
  if (!pages) {
    return undefined;
  }
  const pageOf = new Map(wanted.map(({ itemId }, at) => [itemId, pages[at]]));
  for (const { id, pageId } of before) {
    const next = pageOf.get(id);
    // Something else that has the page keeps its history.
    if (pageId && next !== pageId && !(await isPageTaken(tx, pageId, id))) {
      await replace(tx, pageId, next);
    }
  }
  const withOwn = (item: PlacedItem): PlacedItem => ({
    ...item,
    pageId: pageOf.get(item.id) ?? item.pageId,
  });
  return { ...plan, items: { changed: changed.map(withOwn), added: added.map(withOwn), removed } };
}
