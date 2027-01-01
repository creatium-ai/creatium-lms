'use client';

import { useState } from 'react';
import { nextKey, type Draft, type DraftItem } from '../_modules/draft';
import type { AddForm } from '../_modules/_add/useAddForm';
import {
  checkSet,
  EMPTY_SET,
  SET_FIELDS,
  setFieldId,
  setValuesOf,
  type SetErrors,
  type SetField,
  type SetValues,
} from './set-lesson';

const focusField = (name: SetField): void => document.getElementById(setFieldId(name))?.focus();

/** What is typed about a lesson of questions, and what is missing. `was` is null for a new one. */
export function useQuestionSet(was: DraftItem | null) {
  const [values, setValues] = useState(() => (was ? setValuesOf(was) : EMPTY_SET));
  const [errors, setErrors] = useState<SetErrors>({});
  const [inCategory, setInCategory] = useState<number | null>(null);
  const set = (change: Partial<SetValues>) => {
    setErrors({});
    setValues((now) => ({ ...now, ...change }));
  };
  /** The lesson, or null after saying what is missing and going to it. */
  const check = (key: string): DraftItem | null => {
    const checked = checkSet({ values, inCategory, was, key });
    if (checked.ok) {
      setErrors({});
      return checked.item;
    }
    setErrors(checked.errors);
    focusField(SET_FIELDS.find((name) => checked.errors[name]) ?? 'title');
    return null;
  };
  const isTyped =
    values.title.trim() !== '' || values.chosen.length > 0 || values.category !== null;
  return { values, errors, set, check, isTyped, setInCategory };
}

export type QuestionSetForm = ReturnType<typeof useQuestionSet>;

interface AddOptions {
  draft: Draft;
  form: Pick<AddForm, 'wentIn' | 'isFresh'>;
  onSave: (item: DraftItem) => void;
}

/** Adding a lesson of questions. The fields are empty again for the next one. */
export function useAddQuestionSet({ draft, form, onSave }: AddOptions) {
  const questions = useQuestionSet(null);
  const submit = () => {
    // A second press while it says "Added" is a double click, not another lesson.
    const isAgain = form.isFresh && !questions.isTyped;
    const item = isAgain ? null : questions.check(nextKey(draft));
    if (item) {
      onSave(item);
      form.wentIn([item.title]);
      questions.set(EMPTY_SET);
      focusField('title');
    }
  };
  return { ...questions, submit };
}

export type AddQuestionSet = ReturnType<typeof useAddQuestionSet>;
