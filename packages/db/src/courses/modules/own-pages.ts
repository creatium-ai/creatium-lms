import { type Transaction } from '../../audit.js';
import { copyPage, isPageTaken } from '../../lesson-pages/copy.js';
import { type ModulePlan, type PlacedItem } from './plan.js';

/**
 * Each item with a page of its own. One that names the page of something else, such as an item of
 * the library, gets a copy: writing on in one place must not change the other.
 */
export async function withOwnPages(tx: Transaction, plan: ModulePlan): Promise<ModulePlan> {
  const taken = new Set<string>();
  const own = async (items: readonly PlacedItem[]): Promise<PlacedItem[]> => {
    const done: PlacedItem[] = [];
    for (const item of items) {
      const { id, pageId } = item;
      const isShared = pageId && (taken.has(pageId) || (await isPageTaken(tx, pageId, id)));
      done.push(isShared ? { ...item, pageId: await copyPage(tx, pageId) } : item);
      if (pageId) {
        taken.add(pageId);
      }
    }
    return done;
  };
  const { added, changed, removed } = plan.items;
  return { ...plan, items: { changed: await own(changed), added: await own(added), removed } };
}
