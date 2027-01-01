'use client';

import type { JSX } from 'react';
import { LessonDialog, type ItemDialogProps } from '../_modules/LessonDialog';
import { QuestionSetFields } from './QuestionSetFields';
import { useQuestionSet } from './useQuestionSet';

/** Changes a lesson of questions that is there. A try that runs goes on as it began. */
export function QuestionSetDialog(props: ItemDialogProps): JSX.Element {
  const { module, item, onSave, ...dialog } = props;
  const form = useQuestionSet(item);
  const submit = () => {
    const next = form.check(item.key);
    if (next) {
      onSave(next, module);
    }
  };
  return (
    <LessonDialog {...dialog} onSubmit={submit}>
      <QuestionSetFields form={form} />
    </LessonDialog>
  );
}
