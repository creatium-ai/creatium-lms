'use client';

import type { JSX } from 'react';
import { AssignmentDialog } from '../_assignment/AssignmentDialog';
import { CollectionDialog } from '../_collection/CollectionDialog';
import { QuestionSetDialog } from '../_question-lesson/QuestionSetDialog';
import { itemAt } from './changes';
import type { Draft } from './draft';
import { ItemDialog } from './ItemDialog';
import type { ItemDialogProps } from './LessonDialog';
import { PollItemDialog } from './PollItemDialog';
import { ToolItemDialog } from './ToolItemDialog';

/** The dialog that has the fields of this kind of lesson. `stored`: the modules as they are stored. */
export function ChangeItem({
  stored = [],
  ...props
}: ItemDialogProps & { stored?: Draft }): JSX.Element {
  switch (props.item.content.kind) {
    case 'questions':
      return <QuestionSetDialog {...props} />;
    case 'collection':
      return <CollectionDialog {...props} />;
    case 'assignment':
      return <AssignmentDialog {...props} stored={itemAt(stored, props.item.key)} />;
    case 'poll':
      return <PollItemDialog {...props} stored={itemAt(stored, props.item.key)} />;
    case 'lti':
      return <ToolItemDialog {...props} />;
    default:
      return <ItemDialog {...props} />;
  }
}
