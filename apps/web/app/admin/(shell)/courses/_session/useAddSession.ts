'use client';

import { canBeSeen, Title } from '@open-lms/contracts';
import { useState } from 'react';
import type { AddForm } from '../_modules/_add/useAddForm';
import { nextKey, oneLine, type Draft, type DraftItem } from '../_modules/draft';
import { ITEM_ERRORS } from '../_modules/editor-copy';

const EMPTY = { title: '', description: '' };
type Values = typeof EMPTY;

export const TITLE_FIELD = 'session-title';
const focusTitle = (): void => document.getElementById(TITLE_FIELD)?.focus();

interface AddOptions {
  draft: Draft;
  form: Pick<AddForm, 'wentIn' | 'isFresh'>;
  onSave: (item: DraftItem) => void;
}

/** Adding a classroom session. Its dates are added on the course once it is saved. */
export function useAddSession({ draft, form, onSave }: AddOptions) {
  const [values, setValues] = useState<Values>(EMPTY);
  const [error, setError] = useState<string>();
  const set = (change: Partial<Values>) => {
    setError(undefined);
    setValues((now) => ({ ...now, ...change }));
  };
  const isTyped = values.title.trim() !== '' || values.description.trim() !== '';
  const submit = () => {
    // A second press while it says "Added" is a double click, not another lesson.
    if (form.isFresh && !isTyped) {
      return;
    }
    const title = oneLine(values.title);
    if (Title.safeParse(title).success && canBeSeen(title)) {
      onSave({
        key: nextKey(draft),
        id: null,
        started: false,
        title,
        description: oneLine(values.description) || null,
        content: { kind: 'session' },
      });
      form.wentIn([title]);
      set(EMPTY);
    } else {
      setError(ITEM_ERRORS.title);
    }
    focusTitle();
  };
  return { values, error, set, isTyped, submit };
}

export type AddSession = ReturnType<typeof useAddSession>;
