'use client';

import { nextKey, type Draft, type DraftItem } from '../draft';
import { focusName, useToolLesson, type ToolLesson } from '../useToolLesson';
import type { AddForm } from './useAddForm';

interface AddToolOptions {
  draft: Draft;
  form: Pick<AddForm, 'wentIn' | 'isFresh'>;
  /** Whether its step is open. */
  isWanted: boolean;
  onSave: (item: DraftItem) => void;
}

export type AddTool = ToolLesson & { submit: () => void };

/** Adding a lesson in an outside tool. The next one starts with the same tool. */
export function useAddTool({ draft, form, isWanted, onSave }: AddToolOptions): AddTool {
  const lesson = useToolLesson({ was: null, isWanted });
  const submit = () => {
    // A second press while it says "Added" is a double click, not another lesson.
    const item = form.isFresh && !lesson.isTyped ? null : lesson.check(nextKey(draft));
    if (item) {
      onSave(item);
      form.wentIn([item.title]);
      const fresh = { optional: false, opens: undefined, assessment: false, skillIds: [] };
      lesson.set({ title: '', url: '', ...fresh });
      focusName();
    }
  };
  return { ...lesson, submit };
}
