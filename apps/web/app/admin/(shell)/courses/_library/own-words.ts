import 'server-only';
import { revalidatePath } from 'next/cache';
import { changeLibraryItem, fetchLibraryItem } from '../../../../_api/library';
import { failureOf, type Failure } from '../_actions/outcome';
import { changesOf } from './change/item-values';
import type { OpenedItem } from './change/use-newest-version';
import type { ItemValues } from './item-form';
import { LIBRARY_PATH } from './library-state';
import { toLibraryCard, type LibraryCard } from './load';

export const isSaid = (item: OpenedItem, values: ItemValues): boolean => {
  const edit = changesOf(item, values);
  return edit.ok && edit.body === null;
};

type Saved = { kind: 'added'; title: string } | { kind: 'moved'; latest: LibraryCard } | Failure;

/**
 * Puts the words of the form on an item that one of its earlier tries added, unless it was changed
 * after it was read.
 */
export async function saveOver(item: OpenedItem, values: ItemValues): Promise<Saved> {
  const edit = changesOf(item, values);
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
