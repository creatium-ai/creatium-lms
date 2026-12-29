import { useState } from 'react';
import type { LibraryCard } from '../load';
import type { ItemValues } from '../item-form';
import type { ItemForm } from '../useAddItem';
import { changeItemAction } from './actions';
import type { ChangeItemResult } from './change-item';
import { changesOf, itemValuesOf, type EditableItem } from './item-values';
import { keepTyped, type Clash } from './keep-typed';

export type OpenedItem = EditableItem & { id: string; updatedAt: string };

const isEditable = (card: LibraryCard): card is LibraryCard & OpenedItem =>
  card.content !== undefined;

/**
 * The item the form changes. When someone else saved it first, the form takes the item as it now
 * is around what was typed, and nothing is saved until the person presses Save again.
 */
export function useNewestVersion(opened: OpenedItem, found: Clash[] | null = null) {
  const [seen, setSeen] = useState(opened);
  const [clashes, setClashes] = useState<Clash[] | null>(found);

  const send = async (
    values: ItemValues,
    replace: ItemForm['replace'],
  ): Promise<ChangeItemResult> => {
    const edit = changesOf(seen, values);
    if (!edit.ok) {
      return { kind: 'invalid', errors: edit.errors };
    }
    if (edit.body === null) {
      return { kind: 'changed', title: seen.title };
    }
    setClashes(null);
    const body = { ...edit.body, seenUpdatedAt: seen.updatedAt };
    const answer = await changeItemAction(seen.id, body);
    if (answer.kind !== 'changed_elsewhere') {
      return answer;
    }
    if (isEditable(answer.latest)) {
      const kept = keepTyped(itemValuesOf(seen), values, itemValuesOf(answer.latest));
      replace(kept.values);
      setSeen(answer.latest);
      setClashes(kept.clashes);
    }
    return { kind: 'conflict' };
  };

  return { seen, clashes, send };
}
