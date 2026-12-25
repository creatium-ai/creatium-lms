'use client';

import type { JSX } from 'react';
import { ItemFormDialog } from '../ItemFormDialog';
import { useItemForm, type ItemForm } from '../useAddItem';
import { CHANGE_COPY as C, editTitle, notChanged } from './change-copy';
import { itemValuesOf } from './item-values';
import { useNewestVersion, type OpenedItem } from './use-newest-version';

export interface EditItemDialogProps {
  item: OpenedItem;
  onSaved: (title: string) => void;
  onClose: () => void;
}

/** Changes an item in the library, from what it is now. */
export function EditItemDialog({ item, onSaved, onClose }: EditItemDialogProps): JSX.Element {
  const { seen, clashes, send } = useNewestVersion(item);
  const form: ItemForm = useItemForm({
    initial: itemValuesOf(seen),
    send: (values) => send(values, form.replace),
    onSaved,
  });
  return (
    <ItemFormDialog
      title={editTitle(seen.title)}
      description={C.editNote}
      form={form}
      problem={form.problem && notChanged(form.problem, clashes)}
      submit={{ label: C.save, busy: C.saving }}
      onClose={onClose}
    />
  );
}
