'use client';

import type { JSX } from 'react';
import { ItemFormDialog } from '../ItemFormDialog';
import { useItemForm, type ItemForm } from '../useAddItem';
import { CHANGE_COPY as C, editTitle, notChanged } from './change-copy';
import { itemValuesOf } from './item-values';
import type { Kept } from './keep-typed';
import { useNewestVersion, type OpenedItem } from './use-newest-version';

export interface EditItemDialogProps {
  item: OpenedItem;
  onSaved: (title: string) => void;
  onClose: () => void;
  /** The form opens with what was typed already, put on an item that somebody else changed. */
  kept?: Kept;
}

/** Changes an item in the library, from what it is now. */
export function EditItemDialog(props: EditItemDialogProps): JSX.Element {
  const { item, onSaved, onClose, kept } = props;
  const { seen, clashes, send } = useNewestVersion(item, kept?.clashes);
  const form: ItemForm = useItemForm({
    initial: itemValuesOf(seen),
    start: kept?.values,
    send: (values) => send(values, form.replace),
    onSaved,
  });
  // Said from the start of a form that opens on somebody else's change.
  const failure = form.problem ?? (clashes && !form.busy ? { kind: 'conflict' as const } : null);
  return (
    <ItemFormDialog
      title={editTitle(seen.title)}
      description={C.editNote}
      form={form}
      problem={failure && notChanged(failure, clashes)}
      submit={{ label: C.save, busy: C.saving }}
      onClose={onClose}
    />
  );
}
