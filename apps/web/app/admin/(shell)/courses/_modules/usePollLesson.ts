'use client';

import { useState } from 'react';
import { fieldId } from '../_form/useCourseForm';
import type { DraftItem } from './draft';
import { OPENING_ID } from './OpeningField';
import {
  checkPoll,
  emptyPoll,
  isPollTyped,
  nameOfPoll,
  pollValuesOf,
  type PollErrors,
  type PollValues,
} from './poll-lesson';

export const answerId = (id: string): string => `poll-answer-${id}`;
export const QUESTION_ID = 'poll-question';

const focusField = (id: string): void => document.getElementById(id)?.focus();
export const focusQuestion = (): void => focusField(QUESTION_ID);

function focusFirst({ question, answers, title, opens }: PollErrors): void {
  const [answer] = Object.keys(answers ?? {});
  if (question) {
    focusQuestion();
  } else if (answer) {
    focusField(answerId(answer));
  } else if (title) {
    focusField(fieldId('title'));
  } else if (opens) {
    focusField(OPENING_ID);
  }
}

/** What is typed about a poll, and what is wrong with it. `was`: null for a new one. */
export function usePollLesson(was: DraftItem | null) {
  const [values, setValues] = useState<PollValues>(() => (was ? pollValuesOf(was) : emptyPoll()));
  const [errors, setErrors] = useState<PollErrors>({});
  const set = (change: Partial<PollValues>) => {
    setErrors({});
    setValues((now) => ({ ...now, ...change }));
  };
  /** The lesson, or null after saying what is wrong and going to it. */
  const check = (key: string): DraftItem | null => {
    const checked = checkPoll(values, was, key);
    if (checked.ok) {
      setErrors({});
      return checked.item;
    }
    setErrors(checked.errors);
    focusFirst(checked.errors);
    return null;
  };
  return {
    values,
    errors,
    set,
    check,
    clear: () => set(emptyPoll()),
    name: nameOfPoll(values),
    isTyped: isPollTyped(values),
  };
}

export type PollLesson = ReturnType<typeof usePollLesson>;
