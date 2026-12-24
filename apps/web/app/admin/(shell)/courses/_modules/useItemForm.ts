'use client';

import { useEffect, useState } from 'react';
import type { FieldErrors } from '../_form/course-form';
import { askedKind, filledIn, type Filled } from '../_form/link-shown';
import { fieldId, focusFirst } from '../_form/useCourseForm';
import { nextKey, type Draft, type DraftItem } from './draft';
import { SAID } from './editor-copy';
import { checkItem, EMPTY_ITEM, itemValues, type ItemValues } from './item-form';

/** The kinds an item can have here. An uploaded video becomes one more. */
export type What = 'link' | 'video' | 'package';

/** How long the button says "Added". */
const ADDED_MS = 2000;

export interface ItemFormOptions {
  draft: Draft;
  /** The item to change, or null for a new one. */
  item: DraftItem | null;
  /** What the module it goes to is called. */
  into: string;
  onSave: (item: DraftItem) => void;
}

/** What was said of each item that went in while the dialog was open, and that the last one just did. */
function useAdded(into: string) {
  const [added, setAdded] = useState<readonly string[]>([]);
  const [isFresh, setFresh] = useState(false);
  useEffect(() => {
    if (!isFresh) {
      return undefined;
    }
    const timer = window.setTimeout(() => setFresh(false), ADDED_MS);
    return () => window.clearTimeout(timer);
  }, [isFresh, added]);
  const wentIn = (title: string) => {
    // Another module can be chosen afterwards, and that is not where this one went.
    setAdded((before) => [...before, SAID.added(title, into)]);
    setFresh(true);
  };
  return { added, isFresh, wentIn, settle: () => setFresh(false) };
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

const startOf = (item: DraftItem | null): Filled<ItemValues> => ({ values: itemValues(item) });

const nextAfter = (added: Filled<ItemValues>): Filled<ItemValues> => ({
  values: { ...EMPTY_ITEM, kind: askedKind(added) === 'video' ? 'video' : 'link' },
});

/** What is typed about an item, what is wrong with it, and handing it over. */
export function useItemForm({ draft, item, into, onSave }: ItemFormOptions) {
  const [filled, setFilled] = useState(() => startOf(item));
  const { values } = filled;
  const [isPackage, setPackage] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const { wentIn, ...added } = useAdded(into);

  const set = (change: Partial<ItemValues>) =>
    setFilled((now) => changed(now, change, item?.started === true));
  const choose = (next: What) => {
    setPackage(next === 'package');
    setErrors({});
    if (next !== 'package') {
      set({ kind: next });
    }
  };
  const submit = () => {
    const checked = checkItem(values, item, nextKey(draft));
    if (!checked.ok) {
      setErrors(checked.errors);
      focusFirst(checked.errors);
      return;
    }
    setErrors({});
    onSave(checked.item);
    if (item === null) {
      // Ready for the next one, as several usually go in at once.
      setFilled(nextAfter(filled));
      wentIn(checked.item.title);
      document.getElementById(fieldId('url'))?.focus();
    }
  };
  return {
    values,
    what: isPackage ? ('package' as const) : values.kind,
    errors,
    set,
    choose,
    submit,
    wentIn,
    ...added,
  };
}

export type ItemForm = ReturnType<typeof useItemForm>;
