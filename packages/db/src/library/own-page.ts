import { type Transaction } from '../audit.js';
import { ownPages, replacePage } from '../lesson-pages/copy.js';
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
  previous?: string | null,
): Promise<LibraryContentValues | undefined> {
  const { pageId } = content;
  const wanted = pageId ? [{ pageId, itemId }] : [];
  const own = await ownPages(tx, wanted, previous ? [previous] : []);
  if (own && previous) {
    await replacePage(tx, itemId, previous, own[0]);
  }
  return own && { ...content, pageId: own[0] ?? null };
}
