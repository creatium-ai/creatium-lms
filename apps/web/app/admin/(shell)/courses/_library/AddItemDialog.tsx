'use client';

import { useState, type JSX, type RefObject } from 'react';
import { failureText } from '../_copy/reasons';
import { EditItemDialog } from './change/EditItemDialog';
import { movedItem, type MovedItem } from './change/moved-item';
import { ITEM_COPY as C, ITEM_TITLE, NOT_ADDED, type LinkedKind } from './copy';
import { ItemFormDialog } from './ItemFormDialog';
import { useAddItem } from './useAddItem';

export interface AddItemDialogProps {
  kind: LinkedKind;
  onAdded: (title: string) => void;
  onClose: () => void;
  returnFocus: RefObject<HTMLElement | null>;
}

/** Asks what to add to the library: something that exists already, by its address. */
export function AddItemDialog(props: AddItemDialogProps): JSX.Element {
  const { kind, onAdded, onClose, returnFocus } = props;
  const [moved, setMoved] = useState<MovedItem | null>(null);
  const form = useAddItem(kind, onAdded, (latest, typed) => setMoved(movedItem(latest, typed)));
  // Somebody else has changed it since an earlier try: from here on it is a change of that item.
  if (moved) {
    return <EditItemDialog {...moved} onSaved={onAdded} onClose={onClose} />;
  }
  return (
    <ItemFormDialog
      title={ITEM_TITLE[kind]}
      form={form}
      problem={form.problem && failureText(form.problem, NOT_ADDED)}
      submit={{ label: C.add, busy: C.adding }}
      {...{ onClose, returnFocus }}
    />
  );
}
