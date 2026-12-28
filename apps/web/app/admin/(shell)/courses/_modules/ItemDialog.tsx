'use client';

import type { JSX } from 'react';
import { ItemFields } from './ItemFields';
import { LessonDialog, type ItemDialogProps } from './LessonDialog';
import { useItemForm } from './useItemForm';

/** Changes a lesson that is there: its name, and what it opens where that is an address. */
export function ItemDialog(props: ItemDialogProps): JSX.Element {
  const { module, item, onSave, ...dialog } = props;
  const form = useItemForm({ item, onSave: (next) => onSave(next, module) });
  return (
    <LessonDialog {...dialog} onSubmit={form.submit}>
      <ItemFields form={form} item={item} />
    </LessonDialog>
  );
}
