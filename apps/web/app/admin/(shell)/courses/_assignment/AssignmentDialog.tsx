'use client';

import type { JSX } from 'react';
import type { DraftItem } from '../_modules/draft';
import { LessonDialog, type ItemDialogProps } from '../_modules/LessonDialog';
import { AssignmentFields } from './AssignmentFields';
import { useAssignment } from './useAssignment';

interface AssignmentDialogProps extends ItemDialogProps {
  /** The lesson as it is stored. Once learners review each other, how they do that stays. */
  stored: DraftItem | undefined;
}

/** Changes an assignment that is there. What was handed in for it stays. */
export function AssignmentDialog(props: AssignmentDialogProps): JSX.Element {
  const { module, item, stored, onSave, ...dialog } = props;
  const form = useAssignment(item);
  const submit = () => {
    const next = form.check(item.key);
    if (next) {
      onSave(next, module);
    }
  };
  return (
    <LessonDialog {...dialog} onSubmit={submit}>
      <AssignmentFields form={form} isFixed={stored?.answered === true} />
    </LessonDialog>
  );
}
