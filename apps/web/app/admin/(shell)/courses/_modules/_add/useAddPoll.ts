'use client';

import { nextKey, type Draft, type DraftItem } from '../draft';
import { focusQuestion, usePollLesson, type PollLesson } from '../usePollLesson';
import type { AddForm } from './useAddForm';

interface AddPollOptions {
  draft: Draft;
  form: Pick<AddForm, 'wentIn' | 'isFresh'>;
  onSave: (item: DraftItem) => void;
}

export type AddPoll = PollLesson & { submit: () => void };

/** Adding a poll. The next one starts empty. */
export function useAddPoll({ draft, form, onSave }: AddPollOptions): AddPoll {
  const lesson = usePollLesson(null);
  const submit = () => {
    // A second press while it says "Added" is a double click, not another lesson.
    const item = form.isFresh && !lesson.isTyped ? null : lesson.check(nextKey(draft));
    if (item) {
      onSave(item);
      form.wentIn([item.title]);
      lesson.clear();
      focusQuestion();
    }
  };
  return { ...lesson, submit };
}
