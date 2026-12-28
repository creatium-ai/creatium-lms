import { type Transaction } from '../audit.js';
import { ownPages } from '../lesson-pages/copy.js';
import { type LibraryContentValues } from './types.js';

/**
 * The content with a page of its own. One that names the page of a lesson, or of another item, gets
 * a copy: writing on in one place must not change the other. `itemId` is null for a new item.
 * Undefined when the page is gone.
 */
export async function withOwnPage(
  tx: Transaction,
  content: LibraryContentValues,
  itemId: string | null,
): Promise<LibraryContentValues | undefined> {
  const { pageId } = content;
  if (!pageId) {
    return content;
  }
  const own = await ownPages(tx, [{ pageId, itemId }]);
  return own && { ...content, pageId: own[0] };
}
