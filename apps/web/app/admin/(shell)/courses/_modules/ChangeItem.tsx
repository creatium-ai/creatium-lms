'use client';

import type { JSX } from 'react';
import { AssignmentDialog } from '../_assignment/AssignmentDialog';
import { ItemDialog } from './ItemDialog';
import type { ItemDialogProps } from './LessonDialog';
import { ToolItemDialog } from './ToolItemDialog';

/** The dialog that has the fields of this kind of lesson. */
export function ChangeItem(props: ItemDialogProps): JSX.Element {
  const { kind } = props.item.content;
  if (kind === 'assignment') {
    return <AssignmentDialog {...props} />;
  }
  return kind === 'lti' ? <ToolItemDialog {...props} /> : <ItemDialog {...props} />;
}
