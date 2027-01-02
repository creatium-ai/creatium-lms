'use client';

import type { JSX } from 'react';
import { LessonDialog, type ItemDialogProps } from '../_modules/LessonDialog';
import { CollectionFields } from './CollectionFields';
import { useCollection } from './useCollection';

/** Changes a collection that is there. What people added to it stays. */
export function CollectionDialog(props: ItemDialogProps): JSX.Element {
  const { module, item, onSave, ...dialog } = props;
  const form = useCollection(item);
  const submit = () => {
    const next = form.check(item.key);
    if (next) {
      onSave(next, module);
    }
  };
  return (
    <LessonDialog {...dialog} onSubmit={submit}>
      <CollectionFields form={form} />
    </LessonDialog>
  );
}
