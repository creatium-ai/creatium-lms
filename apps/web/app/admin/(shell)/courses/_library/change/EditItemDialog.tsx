'use client';

import type { JSX } from 'react';
import type { ItemValues } from '../item-form';
import { ItemFormDialog } from '../ItemFormDialog';
import { useItemForm } from '../useAddItem';
import { changeItemAction } from './actions';
import { CHANGE_COPY as C, editTitle, notChanged } from './change-copy';
import type { ChangeItemResult } from './change-item';
import { changesOf, itemValuesOf, type EditableItem } from './item-values';

export interface EditItemDialogProps {
  item: EditableItem & { id: string; updatedAt: string };
  onSaved: (title: string) => void;
  onClose: () => void;
}

/** Changes an item in the library, from what it is now. */
export function EditItemDialog({ item, onSaved, onClose }: EditItemDialogProps): JSX.Element {
  const send = async (values: ItemValues): Promise<ChangeItemResult> => {
    const edit = changesOf(item, values);
    if (!edit.ok) {
      return { kind: 'invalid', errors: edit.errors };
    }
    return edit.body === null
      ? { kind: 'changed', title: item.title }
      : changeItemAction(item.id, { ...edit.body, seenUpdatedAt: item.updatedAt });
  };
  const form = useItemForm({ initial: itemValuesOf(item), send, onSaved });
  return (
    <ItemFormDialog
      title={editTitle(item.title)}
      description={C.editNote}
      form={form}
      problem={form.problem && notChanged(form.problem)}
      submit={{ label: C.save, busy: C.saving }}
      onClose={onClose}
    />
  );
}
