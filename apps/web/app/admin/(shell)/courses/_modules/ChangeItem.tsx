'use client';

import type { JSX } from 'react';
import { AssignmentDialog } from '../_assignment/AssignmentDialog';
import { itemAt } from './changes';
import type { Draft } from './draft';
import { ItemDialog } from './ItemDialog';
import type { ItemDialogProps } from './LessonDialog';
import { PollItemDialog } from './PollItemDialog';
import { ToolItemDialog } from './ToolItemDialog';

/** Changes a lesson. Each kind has its own fields. `stored`: the modules as they are stored. */
export function ChangeItem({
  stored = [],
  ...props
}: ItemDialogProps & { stored?: Draft }): JSX.Element {
  switch (props.item.content.kind) {
    case 'assignment':
      return <AssignmentDialog {...props} stored={itemAt(stored, props.item.key)} />;
    case 'lti':
      return <ToolItemDialog {...props} />;
    case 'poll':
      return <PollItemDialog {...props} stored={itemAt(stored, props.item.key)} />;
    default:
      return <ItemDialog {...props} />;
  }
}
