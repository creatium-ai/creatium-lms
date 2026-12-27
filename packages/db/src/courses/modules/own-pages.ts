import { type Transaction } from '../../audit.js';
import { ownPages } from '../../lesson-pages/copy.js';
import { haveAllPages } from '../../lesson-pages/read.js';
import { type ModulePlan, type PlacedItem } from './plan.js';

/**
 * Each item with a page of its own. One that names the page of something else, such as an item of
 * the library, gets a copy: writing on in one place must not change the other. Undefined when one
 * of the pages is gone.
 */
async function withOwnPages(tx: Transaction, plan: ModulePlan): Promise<ModulePlan | undefined> {
  const { added, changed, removed } = plan.items;
  const wanted = [...changed, ...added].flatMap(({ id, pageId }) =>
    pageId ? [{ pageId, itemId: id }] : [],
  );
  const pages = await ownPages(tx, wanted);
  if (!pages) {
    return undefined;
  }
  const pageOf = new Map(wanted.map(({ itemId }, at) => [itemId, pages[at]]));
  const withOwn = (item: PlacedItem): PlacedItem => ({
    ...item,
    pageId: pageOf.get(item.id) ?? item.pageId,
  });
  return { ...plan, items: { changed: changed.map(withOwn), added: added.map(withOwn), removed } };
}

const pagesOf = ({ items }: ModulePlan): string[] =>
  [...items.added, ...items.changed].flatMap(({ pageId }) => pageId ?? []);

/** Undefined when it names a page that is not the company's, or that the sweep just took. */
export const withItsPages = async (
  tx: Transaction,
  organisationId: string,
  plan: ModulePlan,
): Promise<ModulePlan | undefined> =>
  (await haveAllPages(tx, organisationId, pagesOf(plan))) ? withOwnPages(tx, plan) : undefined;
