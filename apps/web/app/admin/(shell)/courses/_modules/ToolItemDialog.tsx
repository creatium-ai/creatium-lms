'use client';

import type { JSX } from 'react';
import { LessonDialog, type ItemDialogProps } from './LessonDialog';
import { ToolLessonFields } from './ToolLessonFields';
import { useToolLesson } from './useToolLesson';

/** Changes a lesson in an outside tool: its name, where in the tool it starts, or the tool. */
export function ToolItemDialog(props: ItemDialogProps): JSX.Element {
  const { module, item, onSave, ...dialog } = props;
  const lesson = useToolLesson({ was: item, isWanted: true });
  const submit = () => {
    const next = lesson.check(item.key);
    if (next) {
      onSave(next, module);
    }
  };
  return (
    <LessonDialog {...dialog} onSubmit={submit}>
      <ToolLessonFields lesson={lesson} isStarted={item.started} />
    </LessonDialog>
  );
}
