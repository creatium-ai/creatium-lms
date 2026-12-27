import { type AuditActor, recordAudit, type Transaction } from '../audit.js';
import { withLiveTool } from '../courses/content-values.js';
import { idOfTry, recordOfTry } from '../made-by-try.js';
import { libraryItems } from '../schema.js';
import { type Database } from '../sign-in.js';
import { columnsOf, held, writeNewest } from './change.js';
import { findLibraryItem } from './read.js';
import { type LibraryItemRecord, type NewLibraryItem } from './types.js';

/**
 * A try that arrives again. What was sent last holds, as the words or the form may have been changed
 * between the tries, unless somebody else has touched the item since: theirs is left as it is.
 */
async function addedBefore(tx: Transaction, actor: AuditActor, id: string, sent: NewLibraryItem) {
  const item = await held(tx, actor, id);
  if (item && !(await recordOfTry(tx, actor, 'library_item', id)).others) {
    await writeNewest(tx, actor, item, sent);
  }
  return findLibraryItem(tx, actor.organisationId, id) as Promise<LibraryItemRecord>;
}

/**
 * `no_such_tool`: it opens a tool that is not registered, or was removed. With a `key`, sending it
 * again adds nothing.
 */
export const addLibraryItem = (
  db: Database,
  actor: AuditActor,
  { content: sent, key, ...values }: NewLibraryItem & { key?: string },
): Promise<LibraryItemRecord | 'no_such_tool'> =>
  db.transaction(async (tx) => {
    const content = await withLiveTool(tx, actor.organisationId, sent);
    if (!content) {
      return 'no_such_tool';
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
      return addedBefore(tx, actor, id, { ...values, content });
    }
    await recordAudit(tx, actor, {
      action: 'library_item.created',
      targetId: item.id,
      details: {},
    });
    return { ...item, usedInCourses: 0 };
  });
