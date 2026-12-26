import { eq, sql } from 'drizzle-orm';
import { type AuditActor, recordAudit, type Transaction } from '../audit.js';
import { type LibraryField } from '../audit-library.js';
import { linkColumns, placedColumns } from '../courses/content-values.js';
import { holdLessonFiles } from '../lesson-files/read.js';
import { libraryItems } from '../schema.js';
import { type Database } from '../sign-in.js';
import { findLibraryItem, inLibrary } from './read.js';
import {
  type LibraryContentValues,
  type LibraryItemChanges,
  type LibraryItemRecord,
  type LibraryItemRow,
  type NewLibraryItem,
} from './types.js';

function columnsOf(content: LibraryContentValues) {
  // The library has no LTI tools and no uploaded videos, and its table has no column for either.
  const { ltiToolId: _tool, videoId: _file, ...columns } = placedColumns(content);
  const { kind, contentUrl, pageId = null, fileId = null } = content;
  return { ...columns, ...linkColumns(content), kind, contentUrl, pageId, fileId };
}

/** Held to the end, so the sweep does not take the file while the item that names it is saved. */
async function hasFile(tx: Transaction, actor: AuditActor, content?: LibraryContentValues) {
  const ids = content?.fileId ? [content.fileId] : [];
  return (await holdLessonFiles(tx, actor.organisationId, ids)).length === 0;
}

/** `no_such_file`: the uploaded file is not the organisation's, or not there any more. */
export const addLibraryItem = (
  db: Database,
  actor: AuditActor,
  { content, ...values }: NewLibraryItem,
): Promise<LibraryItemRecord | 'no_such_file'> =>
  db.transaction(async (tx) => {
    if (!(await hasFile(tx, actor, content))) {
      return 'no_such_file';
    }
    const [item] = await tx
      .insert(libraryItems)
      .values({
        ...values,
        ...columnsOf(content),
        organisationId: actor.organisationId,
        addedBy: actor.type === 'scim_token' ? null : actor.id,
      })
      .returning();
    await recordAudit(tx, actor, {
      action: 'library_item.created',
      targetId: item.id,
      details: {},
    });
    return (await findLibraryItem(tx, actor.organisationId, item.id)) as LibraryItemRecord;
  });

/** The item as it is, held until the transaction ends. */
async function held(tx: Transaction, actor: AuditActor, id: string) {
  const [item] = await tx
    .select()
    .from(libraryItems)
    .where(inLibrary(actor.organisationId, id))
    .for('update');
  return item as LibraryItemRow | undefined;
}

function changedFields(item: LibraryItemRow, changes: LibraryItemChanges): LibraryField[] {
  const { title, description, content, thumbnailUrl } = changes;
  const newContent = content ? Object.entries(columnsOf(content)) : [];
  const changed: Record<LibraryField, boolean> = {
    title: title !== undefined && title !== item.title,
    description: description !== undefined && description !== item.description,
    content: newContent.some(([column, value]) => item[column as keyof LibraryItemRow] !== value),
    thumbnail: thumbnailUrl !== undefined && thumbnailUrl !== item.thumbnailUrl,
  };
  return (Object.keys(changed) as LibraryField[]).filter((field) => changed[field]);
}

/** To the millisecond, which is all a sender is told. */
const isStale = (item: LibraryItemRow, seen: Date | undefined): boolean =>
  seen !== undefined && item.updatedAt.getTime() !== seen.getTime();

/**
 * Changes the library alone: courses keep the copy they have. Undefined when there is no such item.
 * Nothing is changed for a sender who saw it as it was before someone else's change, unless what
 * they send is already stored: that is a change sent twice, and there is nothing to lose.
 */
export const updateLibraryItem = (
  db: Database,
  actor: AuditActor,
  id: string,
  changes: LibraryItemChanges,
  seenUpdatedAt?: Date,
): Promise<LibraryItemRecord | 'changed_elsewhere' | 'no_such_file' | undefined> =>
  db.transaction(async (tx) => {
    const item = await held(tx, actor, id);
    const changed = item ? changedFields(item, changes) : [];
    if (item && changed.length > 0 && isStale(item, seenUpdatedAt)) {
      return 'changed_elsewhere';
    }
    if (changed.length > 0) {
      const { content, ...rest } = changes;
      if (!(await hasFile(tx, actor, content))) {
        return 'no_such_file';
      }
      await tx
        .update(libraryItems)
        .set({ ...rest, ...(content ? columnsOf(content) : {}), updatedAt: sql`now()` })
        .where(eq(libraryItems.id, id));
      await recordAudit(tx, actor, {
        action: 'library_item.updated',
        targetId: id,
        details: { changed },
      });
    }
    return findLibraryItem(tx, actor.organisationId, id);
  });

/** Puts an item away, or offers it again. Doing it twice changes nothing the second time. */
export const setLibraryItemArchived = (
  db: Database,
  actor: AuditActor,
  id: string,
  archived: boolean,
): Promise<LibraryItemRecord | undefined> =>
  db.transaction(async (tx) => {
    const item = await held(tx, actor, id);
    if (item && (item.archivedAt !== null) !== archived) {
      await tx
        .update(libraryItems)
        .set({ archivedAt: archived ? sql`now()` : null, updatedAt: sql`now()` })
        .where(eq(libraryItems.id, id));
      await recordAudit(tx, actor, {
        action: archived ? 'library_item.archived' : 'library_item.restored',
        targetId: id,
        details: {},
      });
    }
    return findLibraryItem(tx, actor.organisationId, id);
  });
