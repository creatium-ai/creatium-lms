import { inArray } from 'drizzle-orm';
import { type Transaction } from '../../audit.js';
import { courseItems } from '../../schema.js';
import { ownPages, replacePage } from '../../lesson-pages/copy.js';
import { type ModulePlan, type PlacedItem } from './plan.js';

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
    await replacePage(tx, id, pageId, pageOf.get(id));
  }
  const withOwn = (item: PlacedItem): PlacedItem => ({
    ...item,
    pageId: pageOf.get(item.id) ?? item.pageId,
  });
  return { ...plan, items: { changed: changed.map(withOwn), added: added.map(withOwn), removed } };
}
