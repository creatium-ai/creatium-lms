import { eq, sql } from 'drizzle-orm';
import { type AuditActor, recordAudit, type Transaction } from '../audit.js';
import { type LibraryField } from '../audit-library.js';
import { linkColumns, placedColumns, withLiveTool } from '../courses/content-values.js';
import { isWrittenSince } from '../lesson-files/page-since.js';
import { holdLessonFiles } from '../lesson-files/read.js';
import { holdLiveLtiTool } from '../lti/tools.js';
import { libraryItems } from '../schema.js';
import { type Database } from '../sign-in.js';
import { withOwnPage } from './own-page.js';
import { findLibraryItem, inLibrary } from './read.js';
import {
  type LibraryContentValues,
  type LibraryItemChanges,
  type LibraryItemRecord,
  type LibraryItemRow,
  type NewLibraryItem,
} from './types.js';

function columnsOf(content: LibraryContentValues) {
  // The library has no uploaded videos, and its table has no column for one.
  const { videoId: _file, ...columns } = placedColumns(content);
  const { kind, contentUrl, pageId = null, fileId = null } = content;
  return { ...columns, ...linkColumns(content), kind, contentUrl, pageId, fileId };
}

/** Held to the end, so the sweep does not take the file while the item that names it is saved. */
async function hasFile(tx: Transaction, actor: AuditActor, content?: LibraryContentValues) {
  const ids = content?.fileId ? [content.fileId] : [];
  return (await holdLessonFiles(tx, actor.organisationId, ids)).length === 0;
}

type NothingThere = 'no_such_tool' | 'no_such_page' | 'no_such_file';

/**
 * `no_such_tool`: it opens a tool that is not registered, or was removed. `no_such_page`: the page
 * it names is gone. `no_such_file`: the uploaded file is not the organisation's, or is gone.
 */
export const addLibraryItem = (
  db: Database,
  actor: AuditActor,
  { content: sent, ...values }: NewLibraryItem,
): Promise<LibraryItemRecord | NothingThere> =>
  db.transaction(async (tx) => {
    const opened = await withLiveTool(tx, actor.organisationId, sent);
    if (!opened) {
      return 'no_such_tool';
    }
    if (!(await hasFile(tx, actor, opened))) {
      return 'no_such_file';
    }
    const content = await withOwnPage(tx, opened, null);
    if (!content) {
      return 'no_such_page';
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

/** A file for the place of a page that someone wrote on since the file was uploaded. */
const isTooLate = async (
  tx: Transaction,
  { pageId }: LibraryItemRow,
  fileId: string | null | undefined,
): Promise<boolean> => Boolean(pageId && fileId && (await isWrittenSince(tx, { pageId, fileId })));

/** To the millisecond, which is all a sender is told. */
const isStale = (item: LibraryItemRow, seen: Date | undefined): boolean =>
  seen !== undefined && item.updatedAt.getTime() !== seen.getTime();

/** The changes with the tool they name held, or undefined when that tool is not there. */
async function withTool(
  tx: Transaction,
  organisationId: string,
  changes: LibraryItemChanges,
): Promise<LibraryItemChanges | undefined> {
  if (!changes.content) {
    return changes;
  }
  const content = await withLiveTool(tx, organisationId, changes.content);
  return content && { ...changes, content };
}

/** False, with nothing written, when the page it is to have is gone. */
async function writeChanges(
  tx: Transaction,
  actor: AuditActor,
  id: string,
  { content: sent, ...rest }: LibraryItemChanges,
  changed: LibraryField[],
): Promise<boolean> {
  // Only now is it certain to be written: a refused change must leave no copy of a page behind.
  const content = sent && (await withOwnPage(tx, sent, id));
  if (sent && !content) {
    return false;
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
  return true;
}

/**
 * Changes the library alone: courses keep the copy they have. Undefined when there is no such item.
 * Nothing is changed for a sender who saw it as it was before someone else's change, unless what
 * they send is already stored: that is a change sent twice, and there is nothing to lose.
 */
export const updateLibraryItem = (
  db: Database,
  actor: AuditActor,
  id: string,
  sent: LibraryItemChanges,
  seenUpdatedAt?: Date,
): Promise<LibraryItemRecord | 'changed_elsewhere' | NothingThere | undefined> =>
  db.transaction(async (tx) => {
    const item = await held(tx, actor, id);
    if (!item) {
      return undefined;
    }
    const changes = await withTool(tx, actor.organisationId, sent);
    if (!changes) {
      return 'no_such_tool';
    }
    const changed = changedFields(item, changes);
    if (changed.length > 0) {
      if (isStale(item, seenUpdatedAt)) {
        return 'changed_elsewhere';
      }
      // The page is held before the file: see `isWrittenSince`.
      const isLate = await isTooLate(tx, item, changes.content?.fileId);
      if (!(await hasFile(tx, actor, changes.content))) {
        return 'no_such_file';
      }
      if (isLate) {
        return 'changed_elsewhere';
      }
      if (!(await writeChanges(tx, actor, id, changes, changed))) {
        return 'no_such_page';
      }
    }
    return findLibraryItem(tx, actor.organisationId, id);
  });

/** Whether an item that was put away can be offered again: one of a removed tool opens nothing. */
const hasItsTool = async (
  tx: Transaction,
  { organisationId, ltiToolId }: LibraryItemRow,
): Promise<boolean> =>
  ltiToolId === null || (await holdLiveLtiTool(tx, organisationId, ltiToolId)) !== undefined;

/** Puts an item away, or offers it again. Doing it twice changes nothing the second time. */
export const setLibraryItemArchived = (
  db: Database,
  actor: AuditActor,
  id: string,
  archived: boolean,
): Promise<LibraryItemRecord | 'no_such_tool' | undefined> =>
  db.transaction(async (tx) => {
    const item = await held(tx, actor, id);
    if (item && (item.archivedAt !== null) !== archived) {
      if (!archived && !(await hasItsTool(tx, item))) {
        return 'no_such_tool';
      }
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
