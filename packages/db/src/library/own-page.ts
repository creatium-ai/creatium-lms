import { type Transaction } from '../audit.js';
import { copyPage, isPageTaken } from '../lesson-pages/copy.js';
import { type LibraryContentValues } from './types.js';

/**
 * The content with a page of its own. One that names the page of a lesson, or of another item, gets
 * a copy: writing on in one place must not change the other. `itemId` is null for a new item.
 */
export async function withOwnPage(
  tx: Transaction,
  content: LibraryContentValues,
  itemId: string | null,
): Promise<LibraryContentValues> {
  const { pageId } = content;
  return pageId && (await isPageTaken(tx, pageId, itemId))
    ? { ...content, pageId: await copyPage(tx, pageId) }
    : content;
}
