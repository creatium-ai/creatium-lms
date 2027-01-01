'use client';

import type { JSX } from 'react';
import type { DraftItem } from './draft';
import { LessonDialog, type ItemDialogProps } from './LessonDialog';
import { PollFields } from './PollFields';
import { usePollLesson } from './usePollLesson';

export interface PollItemDialogProps extends ItemDialogProps {
  /** The lesson as it is stored: people could pick only the answers that it has there. */
  stored: DraftItem | undefined;
}

const fixedOf = (stored: DraftItem | undefined): ReadonlySet<string> | null =>
  stored?.answered && stored.content.kind === 'poll'
    ? new Set(stored.content.options.map(({ id }) => id))
    : null;

/** Changes a poll. What people answered already stays as it was. */
export function PollItemDialog(props: PollItemDialogProps): JSX.Element {
  const { module, item, stored, onSave, ...dialog } = props;
  const lesson = usePollLesson(item);
  const submit = () => {
    const next = lesson.check(item.key);
    if (next) {
      onSave(next, module);
    }
  };
  return (
    <LessonDialog {...dialog} onSubmit={submit}>
      <PollFields lesson={lesson} fixed={fixedOf(stored)} />
    </LessonDialog>
  );
}
