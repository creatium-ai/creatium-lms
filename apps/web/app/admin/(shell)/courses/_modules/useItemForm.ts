'use client';

import { useState } from 'react';
import { filledIn, type Filled } from '../_form/link-shown';
import { focusFirst } from '../_form/useCourseForm';
import { asVideoLink } from '../_form/video-page';
import type { DraftItem } from './draft';
import { checkItem, itemValues, type ItemErrors, type ItemValues } from './item-form';
import { OPENING_ID } from './OpeningField';

export interface ItemFormOptions {
  item: DraftItem;
  onSave: (item: DraftItem) => void;
}

/** One that people have opened stays the kind it is, also when an embed code is pasted. */
function changed(
  now: Filled<ItemValues>,
  change: Partial<ItemValues>,
  isStarted: boolean,
): Filled<ItemValues> {
  const next = filledIn(now, change);
  const isOtherKind = next.values.kind !== now.values.kind;
  return isStarted && isOtherKind ? { values: { ...now.values, ...change } } : next;
}

/** What is typed about an item, what is wrong with it, and handing it over. */
export function useItemForm({ item, onSave }: ItemFormOptions) {
  const [errors, setErrors] = useState<ItemErrors>({});
  const [{ values }, setFilled] = useState<Filled<ItemValues>>(() => ({
    values: itemValues(item),
  }));
  const set = (change: Partial<ItemValues>) => {
    setFilled((now) => changed(now, change, item.started));
    if ('opens' in change) {
      setErrors((now) => ({ ...now, opens: undefined }));
    }
  };
  const choose = (kind: ItemValues['kind']) => {
    setErrors({});
    set({ kind });
  };
  const makeLink = () => {
    setErrors({});
    setFilled(asVideoLink);
  };
  const submit = () => {
    const checked = checkItem(values, item, item.key);
    setErrors(checked.ok ? {} : checked.errors);
    if (checked.ok) {
      onSave(checked.item);
    } else if (Object.keys(checked.errors).join() === 'opens') {
      document.getElementById(OPENING_ID)?.focus();
    } else {
      focusFirst(checked.errors);
    }
  };
  // One that people have opened stays the kind it is.
  return { values, set, errors, choose, submit, makeLink: item.started ? undefined : makeLink };
}

export type ItemForm = ReturnType<typeof useItemForm>;
