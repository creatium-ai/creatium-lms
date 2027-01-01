'use client';

import type { JSX } from 'react';
import { QuestionSetDialog } from '../_question-lesson/QuestionSetDialog';
import { ToolItemDialog } from './ToolItemDialog';
import { ItemDialog } from './ItemDialog';
import type { ItemDialogProps } from './LessonDialog';

/** The dialog that has the fields of this kind of lesson. */
export function ChangeItem(props: ItemDialogProps): JSX.Element {
  const { kind } = props.item.content;
  if (kind === 'questions') {
    return <QuestionSetDialog {...props} />;
  }
  return kind === 'lti' ? <ToolItemDialog {...props} /> : <ItemDialog {...props} />;
}
