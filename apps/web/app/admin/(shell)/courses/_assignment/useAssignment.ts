'use client';

import { useState } from 'react';
import { nextKey, type Draft, type DraftItem } from '../_modules/draft';
import { OPENING_ID } from '../_modules/OpeningField';
import type { AddForm } from '../_modules/_add/useAddForm';
import {
  type AssignmentErrors,
  assignmentField,
  type AssignmentValues,
  assignmentValuesOf,
  checkAssignment,
  emptyAssignment,
} from './assignment-lesson';

/** The id of a question of the review on the page. */
export const questionId = (id: string): string => `review-question-${id}`;

const FIELDS = ['title', 'instructions', 'accepts', 'opens'] as const;

const focusField = (name: keyof AssignmentValues): void =>
  document.getElementById(name === 'opens' ? OPENING_ID : assignmentField(name))?.focus();

/** What is typed about an assignment, and what is missing. `was` is null for a new one. */
export function useAssignment(was: DraftItem | null) {
  const [values, setValues] = useState(() => (was ? assignmentValuesOf(was) : emptyAssignment()));
  const [errors, setErrors] = useState<AssignmentErrors>({});
  const set = (change: Partial<AssignmentValues>) => {
    setErrors({});
    setValues((now) => ({ ...now, ...change }));
  };
  /** The lesson, or null after saying what is missing and going to it. */
  const check = (key: string): DraftItem | null => {
    const checked = checkAssignment({ values, was, key });
    if (checked.ok) {
      setErrors({});
      return checked.item;
    }
    setErrors(checked.errors);
    const field = FIELDS.find((name) => checked.errors[name]);
    const [question] = Object.keys(checked.errors.peers ?? {});
    if (field === undefined && question !== undefined) {
      document.getElementById(questionId(question))?.focus();
    } else {
      focusField(field ?? 'title');
    }
    return null;
  };
  const isTyped = values.title.trim() !== '' || values.instructions.trim() !== '';
  return { values, errors, set, check, isTyped };
}

export type AssignmentForm = ReturnType<typeof useAssignment>;

interface AddOptions {
  draft: Draft;
  form: Pick<AddForm, 'wentIn' | 'isFresh'>;
  onSave: (item: DraftItem) => void;
}

/** Adding an assignment. The fields are empty again for the next one. */
export function useAddAssignment({ draft, form, onSave }: AddOptions) {
  const assignment = useAssignment(null);
  const submit = () => {
    // A second press while it says "Added" is a double click, not another lesson.
    const isAgain = form.isFresh && !assignment.isTyped;
    const item = isAgain ? null : assignment.check(nextKey(draft));
    if (item) {
      onSave(item);
      form.wentIn([item.title]);
      assignment.set(emptyAssignment());
      focusField('title');
    }
  };
  return { ...assignment, submit };
}

export type AddAssignment = ReturnType<typeof useAddAssignment>;
