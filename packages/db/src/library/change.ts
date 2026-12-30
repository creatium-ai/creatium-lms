import { eq, sql } from 'drizzle-orm';
import { haveSkills, selected, type Selection, setLibrarySkills } from '../assessment-skills.js';
import { type AuditActor, recordAudit, type Transaction } from '../audit.js';
import { type LibraryField } from '../audit-library.js';
import { linkColumns, placedColumns, withLiveTool } from '../courses/content-values.js';
import { isWrittenSince } from '../lesson-files/page-since.js';
import { holdLessonFiles } from '../lesson-files/read.js';
import { holdLiveLtiTool } from '../lti/tools.js';
import { libraryItems } from '../schema.js';
import { requireSeen } from '../seen-name.js';
import { type Database } from '../sign-in.js';
import { withOwnPage } from './own-page.js';
import { findLibraryItem, held } from './read.js';
import {
  type LibraryContentValues,
  type LibraryItemChanges,
  type LibraryKindName,
  type LibraryItemRecord,
  type LibraryItemRow,
} from './types.js';

export type Missing = 'no_such_tool' | 'no_such_page' | 'no_such_skill' | 'no_such_file';

export function columnsOf(content: LibraryContentValues) {
  // The library has no uploaded videos, and its table has no column for one.
  const { videoId: _file, ...columns } = placedColumns(content);
  const { kind, contentUrl, pageId = null, fileId = null } = content;
  return { ...columns, ...linkColumns(content), kind, contentUrl, pageId, fileId };
}

/** Held to the end, so the sweep does not take the file while the item that names it is saved. */
export async function hasFile(tx: Transaction, actor: AuditActor, content?: LibraryContentValues) {
  const ids = content?.fileId ? [content.fileId] : [];
  return (await holdLessonFiles(tx, actor.organisationId, ids)).length === 0;
}

export async function checkedContent(
  tx: Transaction,
  { organisationId, id }: AuditActor,
  sent: LibraryContentValues,
  previous?: LibraryItemRow,
) {
  const content = await withLiveTool(tx, organisationId, sent, id, previous);
  if (!content) {
    return 'no_such_tool' as const;
  }
  return (await haveSkills(tx, organisationId, [content])) ? content : ('no_such_skill' as const);
}

/** An edit can omit the skill picker. An explicit empty selection still clears the assessment. */
function keepSelection(item: LibraryItemRow & Selection, content: LibraryContentValues) {
  if (
    content.kind === 'lti' &&
    item.kind === 'lti' &&
    content.activity === 'assessment' &&
    content.skillIds === undefined
  ) {
    return { ...content, skillIds: item.skillIds };
  }
  return content;
}

function differentContent(item: LibraryItemRow & Selection, content: LibraryContentValues) {
  if (selected(content).join() !== item.skillIds?.join()) {
    return true;
  }
  return Object.entries(columnsOf(content)).some(
    ([column, value]) => item[column as keyof LibraryItemRow] !== value,
  );
}

function changedFields(
  item: LibraryItemRow & Selection,
  changes: LibraryItemChanges,
): LibraryField[] {
  const { title, description, content, thumbnailUrl } = changes;
  const changed: Record<LibraryField, boolean> = {
    title: title !== undefined && title !== item.title,
    description: description !== undefined && description !== item.description,
    content: content !== undefined && differentContent(item, content),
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

/** False, with nothing written, when the page it is to have is gone. */
async function writeChanges(
  tx: Transaction,
  actor: AuditActor,
  { id, pageId }: LibraryItemRow,
  { content: sent, ...rest }: LibraryItemChanges,
  changed: LibraryField[],
): Promise<boolean> {
  // Only now is it certain to be written: a refused change must leave no copy of a page behind.
  const content = sent && (await withOwnPage(tx, sent, id, pageId));
  if (sent && !content) {
    return false;
  }
  await tx
    .update(libraryItems)
    .set({ ...rest, ...(content ? columnsOf(content) : {}), updatedAt: sql`now()` })
    .where(eq(libraryItems.id, id));
  if (content) {
    await setLibrarySkills(tx, actor.organisationId, id, content);
  }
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
  { kinds, ...sent }: LibraryItemChanges & { kinds?: readonly LibraryKindName[] },
  seenUpdatedAt?: Date,
): Promise<LibraryItemRecord | 'changed_elsewhere' | Missing | undefined> =>
  db.transaction(async (tx) => {
    const item = await held(tx, actor, id, kinds);
    if (!item) {
      return undefined;
    }
    const content =
      sent.content && (await checkedContent(tx, actor, keepSelection(item, sent.content), item));
    if (typeof content === 'string') {
      return content;
    }
    const changes = { ...sent, content };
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
      requireSeen('title', changes.title, item.title);
      if (!(await writeChanges(tx, actor, item, changes, changed))) {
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
  kinds?: readonly LibraryKindName[],
): Promise<LibraryItemRecord | 'no_such_tool' | undefined> =>
  db.transaction(async (tx) => {
    const item = await held(tx, actor, id, kinds);
    if (!item) {
      return undefined;
    }
    if ((item.archivedAt !== null) !== archived) {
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
