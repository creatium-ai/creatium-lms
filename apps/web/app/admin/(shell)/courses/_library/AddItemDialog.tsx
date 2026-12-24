'use client';

import type { LibraryKind } from '@open-lms/contracts';
import type { JSX, RefObject } from 'react';
import { failureText } from '../_copy/reasons';
import { ITEM_COPY as C, ITEM_TITLE, NOT_ADDED } from './copy';
import { ItemFormDialog } from './ItemFormDialog';
import { useAddItem } from './useAddItem';

export interface AddItemDialogProps {
  kind: LibraryKind;
  onAdded: (title: string) => void;
  onClose: () => void;
  returnFocus: RefObject<HTMLElement | null>;
}

/** Asks what to add to the library: something that exists already, by its address. */
export function AddItemDialog(props: AddItemDialogProps): JSX.Element {
  const { kind, onAdded, onClose, returnFocus } = props;
  const form = useAddItem(kind, onAdded);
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
