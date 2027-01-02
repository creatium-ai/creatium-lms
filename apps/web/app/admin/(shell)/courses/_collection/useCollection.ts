'use client';

import type { ShownLessonGroups } from '@open-lms/contracts';
import { useState } from 'react';
import { nextKey, type Draft, type DraftItem } from '../_modules/draft';
import type { AddForm } from '../_modules/_add/useAddForm';
import {
  checkCollection,
  collectionValuesOf,
  emptyCollection,
  NO_ERRORS,
  shownOf,
  type CollectionErrors,
  type CollectionValues,
  type DraftField,
} from './collection-lesson';

/** The id of its field on the page. */
export const collectionField = (name: string, fieldId?: string): string =>
  ['collection', name, fieldId].filter(Boolean).join('-');

const focus = (id: string): void => document.getElementById(id)?.focus();

/** Goes to the first thing that is missing. */
function focusWrong({ title, fields }: CollectionErrors, drafts: readonly DraftField[]): void {
  const wrong = shownOf(drafts).find(({ id }) => fields[id]);
  if (title || !wrong) {
    focus(collectionField('title'));
  } else {
    focus(collectionField(fields[wrong.id]?.label ? 'label' : 'options', wrong.id));
  }
}

/** Which entries stay with the group they were added for, while new ones are for others too. */
function openingToGroups(before?: ShownLessonGroups, now?: ShownLessonGroups) {
  const wasApart = before?.mode === 'apart';
  const isApart = now?.mode === 'apart';
  return {
    opensGroups: wasApart && !isApart,
    /** They were written for the groups of another set. */
    changesSet: wasApart && isApart && before.setId !== now.setId,
  };
}

/** What a change of a saved lesson opens, which the entries that are there do not follow. */
function openingOf(was: DraftItem | null, { seenBy, groups }: CollectionValues) {
  const before = was?.id && was.content.kind === 'collection' ? was.content : undefined;
  return {
    /** They were written for the authors alone, and new ones are for everyone. */
    opensUp: before?.seenBy === 'authors' && seenBy === 'everyone',
    ...openingToGroups(before?.groups, groups),
  };
}

/** What is typed about a collection, and what is missing. `was` is null for a new one. */
export function useCollection(was: DraftItem | null) {
  const [values, setValues] = useState(() => (was ? collectionValuesOf(was) : emptyCollection()));
  const [errors, setErrors] = useState(NO_ERRORS);
  const set = (change: Partial<CollectionValues>) => {
    setErrors(NO_ERRORS);
    setValues((now) => ({ ...now, ...change }));
  };
  const setFields = (next: (fields: readonly DraftField[]) => readonly DraftField[]) => {
    setErrors(NO_ERRORS);
    setValues((now) => ({ ...now, fields: next(now.fields) }));
  };
  const setField = (id: string, change: Partial<DraftField>) =>
    setFields((fields) =>
      fields.map((field) => (field.id === id ? { ...field, ...change } : field)),
    );
  /** The lesson, or null after saying what is missing and going to it. */
  const check = (key: string): DraftItem | null => {
    const checked = checkCollection({ values, was, key });
    if (checked.ok) {
      setErrors(NO_ERRORS);
      return checked.item;
    }
    setErrors(checked.errors);
    focusWrong(checked.errors, values.fields);
    return null;
  };
  const isTyped =
    values.title.trim() !== '' || values.fields.some(({ label }) => label.trim() !== '');
  const opening = openingOf(was, values);
  return { values, errors, set, setFields, setField, check, isTyped, ...opening };
}
export type CollectionForm = ReturnType<typeof useCollection>;

interface AddOptions {
  draft: Draft;
  form: Pick<AddForm, 'wentIn' | 'isFresh'>;
  onSave: (item: DraftItem) => void;
}

/** Adding a collection. The fields are empty again for the next one. */
export function useAddCollection({ draft, form, onSave }: AddOptions) {
  const collection = useCollection(null);
  const submit = () => {
    // A second press while it says "Added" is a double click, not another lesson.
    const isAgain = form.isFresh && !collection.isTyped;
    const item = isAgain ? null : collection.check(nextKey(draft));
    if (item) {
      onSave(item);
      form.wentIn([item.title]);
      collection.set(emptyCollection());
      focus(collectionField('title'));
    }
  };
  return { ...collection, submit };
}
export type AddCollection = ReturnType<typeof useAddCollection>;
