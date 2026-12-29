import { eq } from 'drizzle-orm';
import { setLibrarySkills } from '../assessment-skills.js';
import { type AuditActor, recordAudit, type Transaction } from '../audit.js';
import { holdPageKey } from '../lesson-pages/read.js';
import { idOfTry } from '../made-by-try.js';
import { libraryItems } from '../schema.js';
import { type Database } from '../sign-in.js';
import { checkedContent, columnsOf, hasFile, type Missing } from './change.js';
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
  if (await held(tx, actor, id)) {
    return findLibraryItem(tx, actor.organisationId, id);
  }
  return undefined;
}

async function afterConflict(tx: Transaction, actor: AuditActor, id: string | undefined) {
  const stored = id && (await addedBefore(tx, actor, id));
  if (!stored) {
    throw new Error('Library item missing after insert conflict');
  }
  return stored;
}

/** Only for an item that is there: a try that arrives again must leave no copy of a page behind. */
async function onItsOwnPage(tx: Transaction, item: LibraryItemRow, content: LibraryContentValues) {
  const pageId = (await withOwnPage(tx, content, item.id))?.pageId ?? null;
  if (pageId !== item.pageId) {
    await tx.update(libraryItems).set({ pageId }).where(eq(libraryItems.id, item.id));
  }
}

async function insertItem(
  tx: Transaction,
  actor: AuditActor,
  id: string | undefined,
  { content, ...values }: NewLibraryItem,
) {
  const [item] = await tx
    .insert(libraryItems)
    .values({
      ...values,
      ...columnsOf(content),
      id,
      organisationId: actor.organisationId,
      addedBy: actor.type === 'scim_token' ? null : actor.id,
    })
    // Either unique index can meet another try.
    .onConflictDoNothing()
    .returning();
  return item;
}

/**
 * `no_such_tool`: it opens a tool that is not registered, or was removed. `no_such_page`: the page
 * it names is gone. `no_such_skill`: a skill it checks is gone. `no_such_file`: the uploaded file is
 * not the organisation's, or is gone. With a `key`, sending it again adds nothing.
 */
export const addLibraryItem = (
  db: Database,
  actor: AuditActor,
  { content: sent, key, ...values }: NewLibraryItem & { key?: string },
): Promise<LibraryItemRecord | Missing> =>
  db.transaction(async (tx) => {
    const id = key === undefined ? undefined : idOfTry('library-item', actor, key);
    const content = await checkedContent(tx, actor, sent);
    if (typeof content === 'string') {
      // A retry can name a skill that was deleted after the original add.
      return id && content === 'no_such_skill'
        ? ((await addedBefore(tx, actor, id)) ?? content)
        : content;
    }
    // Only after the insert wins does withOwnPage take a write lock.
    if (content.pageId && !(await holdPageKey(tx, actor.organisationId, content.pageId))) {
      return 'no_such_page';
    }
    if (!(await hasFile(tx, actor, content))) {
      return 'no_such_file';
    }
    const item = await insertItem(tx, actor, id, { ...values, content });
    if (!item) {
      return afterConflict(tx, actor, id);
    }
    await setLibrarySkills(tx, actor.organisationId, item.id, content);
    await recordAudit(tx, actor, {
      action: 'library_item.created',
      targetId: item.id,
      details: {},
    });
    await onItsOwnPage(tx, item, content);
    return (await findLibraryItem(tx, actor.organisationId, item.id)) as LibraryItemRecord;
  });
