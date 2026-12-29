import 'server-only';
import { revalidatePath } from 'next/cache';
import { changeLibraryItem, fetchLibraryItem } from '../../../../_api/library';
import { failureOf, type Failure } from '../_actions/outcome';
import { changesOf, itemValuesOf, type EditableItem } from './change/item-values';
import type { OpenedItem } from './change/use-newest-version';
import { checkItem, type ItemValues } from './item-form';
import { LIBRARY_PATH } from './library-state';
import { toLibraryCard, type LibraryCard } from './load';

/** The form as the API stores it: a bare address gets its slash, and is no other words for that. */
function asStored(values: ItemValues): ItemValues {
  const checked = checkItem(values);
  if (!checked.ok) {
    return values;
  }
  const { title, description = null, content } = checked.body;
  // A file is sent by its id, and comes back as the whole of what the LMS keeps of it.
  const kept =
    content.kind === 'file' ? { kind: 'file', file: { fileId: content.fileId } } : content;
  return itemValuesOf({ title, description, content: kept as EditableItem['content'] });
}

export const isSaid = (item: OpenedItem, values: ItemValues): boolean => {
  const edit = changesOf(item, asStored(values));
  return edit.ok && edit.body === null;
};

type Saved = { kind: 'added'; title: string } | { kind: 'moved'; latest: LibraryCard } | Failure;

/**
 * Puts the words of the form on an item that one of its earlier tries added, unless it was changed
 * after it was read.
 */
export async function saveOver(item: OpenedItem, values: ItemValues): Promise<Saved> {
  const edit = changesOf(item, asStored(values));
  if (!edit.ok || edit.body === null) {
    return { kind: 'failed', requestId: null };
  }
  const answer = await changeLibraryItem(item.id, {
    ...edit.body,
    seenUpdatedAt: item.updatedAt,
  });
  if (answer.ok) {
    revalidatePath(LIBRARY_PATH);
    return { kind: 'added', title: answer.data.title };
  }
  if (answer.kind !== 'conflict') {
    return failureOf(answer);
  }
  const now = await fetchLibraryItem(item.id);
  return now.ok ? { kind: 'moved', latest: toLibraryCard(now.data) } : failureOf(now);
}
