'use client';

import type { JSX } from 'react';
import { LessonDialog, type ItemDialogProps } from '../_modules/LessonDialog';
import { AssignmentFields } from './AssignmentFields';
import { useAssignment } from './useAssignment';

/** Changes an assignment that is there. What was handed in for it stays. */
export function AssignmentDialog(props: ItemDialogProps): JSX.Element {
  const { module, item, onSave, ...dialog } = props;
  const form = useAssignment(item);
  const submit = () => {
    const next = form.check(item.key);
    if (next) {
      onSave(next, module);
    }
  };
  return (
    <LessonDialog {...dialog} onSubmit={submit}>
      <AssignmentFields form={form} />
    </LessonDialog>
  );
}
