import { eq } from 'drizzle-orm';
import { selected, setLibrarySkills } from '../assessment-skills.js';
import { type AuditActor, recordAudit, type Transaction } from '../audit.js';
import { holdPageKey } from '../lesson-pages/read.js';
import { idOfTry } from '../made-by-try.js';
import { libraryItems } from '../schema.js';
import { type Database } from '../sign-in.js';
import { checkedContent, columnsOf, type Missing } from './change.js';
import { withOwnPage } from './own-page.js';
import { findLibraryItem, held } from './read.js';
import {
  type LibraryContentValues,
  type LibraryItemRecord,
  type LibraryItemRow,
  type NewLibraryItem,
} from './types.js';

/**
 * A try that arrives again writes nothing: the item may have been changed since, also by its own
 * author. Held, so that a change being saved is over and answered.
 */
async function addedBefore(tx: Transaction, actor: AuditActor, id: string) {
  await held(tx, actor, id);
  return findLibraryItem(tx, actor.organisationId, id) as Promise<LibraryItemRecord>;
}

/** Only for an item that is there: a try that arrives again must leave no copy of a page behind. */
async function onItsOwnPage(tx: Transaction, item: LibraryItemRow, content: LibraryContentValues) {
  const pageId = (await withOwnPage(tx, content, item.id))?.pageId ?? null;
  if (pageId === item.pageId) {
    return item;
  }
  const [stored] = await tx
    .update(libraryItems)
    .set({ pageId })
    .where(eq(libraryItems.id, item.id))
    .returning();
  return stored;
}

/**
 * `no_such_tool`: it opens a tool that is not registered, or was removed. `no_such_page`: the page
 * it names is gone. `no_such_skill`: a skill it checks is gone. With a `key`, sending it again adds nothing.
 */
export const addLibraryItem = (
  db: Database,
  actor: AuditActor,
  { content: sent, key, ...values }: NewLibraryItem & { key?: string },
): Promise<LibraryItemRecord | Missing> =>
  db.transaction(async (tx) => {
    const content = await checkedContent(tx, actor.organisationId, sent);
    if (typeof content === 'string') {
      return content;
    }
    // Only after the insert wins does withOwnPage take a write lock.
    if (content.pageId && !(await holdPageKey(tx, actor.organisationId, content.pageId))) {
      return 'no_such_page';
    }
    const [item] = await tx
      .insert(libraryItems)
      .values({
        ...values,
        ...columnsOf(content),
        id: key === undefined ? undefined : idOfTry('library-item', actor, key),
        organisationId: actor.organisationId,
        addedBy: actor.type === 'scim_token' ? null : actor.id,
      })
      // Not on the id alone: the other unique index can be the one that meets the other try.
      .onConflictDoNothing()
      .returning();
    if (!item) {
      const id = idOfTry('library-item', actor, key as string);
      return addedBefore(tx, actor, id);
    }
    await setLibrarySkills(tx, actor.organisationId, item.id, content);
    await recordAudit(tx, actor, {
      action: 'library_item.created',
      targetId: item.id,
      details: {},
    });
    const stored = await onItsOwnPage(tx, item as LibraryItemRow, content);
    return { ...stored, usedInCourses: 0, skillIds: selected(content) };
  });
