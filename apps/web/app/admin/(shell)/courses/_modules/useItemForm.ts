'use client';

import { useEffect, useState } from 'react';
import type { FieldErrors } from '../_form/course-form';
import { askedKind, EMPTY_LINK, filledIn, type Filled, type LinkValues } from '../_form/link-shown';
import { useLinkDefaults } from '../_form/use-link-defaults';
import { fieldId, focusFirst } from '../_form/useCourseForm';
import { asVideoLink } from '../_form/video-page';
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
  /** What a new link is to begin with: a web page, unless told otherwise. */
  as?: LinkValues['activity'];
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

type Start = Pick<ItemFormOptions, 'item' | 'as'>;

const startOf = ({ item, as = EMPTY_LINK.activity }: Start): Filled<ItemValues> => ({
  values: item ? itemValues(item) : { ...EMPTY_ITEM, activity: as },
});

const nextAfter = (added: Filled<ItemValues>): Filled<ItemValues> => ({
  values: { ...EMPTY_ITEM, kind: askedKind(added) === 'video' ? 'video' : 'link' },
});

/** A second press while it says "Added" is a double click, not a form sent empty. */
const isRepeat = (isFresh: boolean, { url, title, description }: ItemValues): boolean =>
  isFresh && [url, title, description].every((typed) => typed === '');

const focusAddress = () => document.getElementById(fieldId('url'))?.focus();

function useTyped({ item, as }: Start, clearErrors: () => void) {
  const [{ values }, setFilled] = useState(() => startOf({ item, as }));
  const link = useLinkDefaults(item === null);
  const set = (change: Partial<ItemValues>) => {
    link.note(change);
    setFilled((now) => changed(now, change, item?.started === true));
  };
  const startNext = () => {
    setFilled(nextAfter);
    link.startAgain();
    focusAddress();
  };
  const makeLink = () => {
    setFilled(asVideoLink);
    clearErrors();
  };
  return {
    values: link.shown(values),
    set,
    // One that people have opened stays the kind it is.
    makeLink: item?.started ? undefined : makeLink,
    startNext,
  };
}

/** What is typed about an item, what is wrong with it, and handing it over. */
export function useItemForm({ draft, item, as, into, onSave }: ItemFormOptions) {
  const [errors, setErrors] = useState<FieldErrors>({});
  const { startNext, ...typed } = useTyped({ item, as }, () => setErrors({}));
  const { values, set } = typed;
  const [isPackage, setPackage] = useState(false);
  const { wentIn, ...added } = useAdded(into);

  const choose = (next: What) => {
    setPackage(next === 'package');
    setErrors({});
    if (next !== 'package') {
      set({ kind: next });
    }
  };
  const submit = () => {
    if (isRepeat(added.isFresh, values)) {
      focusAddress();
      return;
    }
    const checked = checkItem(values, item, nextKey(draft));
    setErrors(checked.ok ? {} : checked.errors);
    if (!checked.ok) {
      focusFirst(checked.errors);
      return;
    }
    onSave(checked.item);
    if (item === null) {
      // Ready for the next one, as several usually go in at once.
      startNext();
      wentIn(checked.item.title);
    }
  };
  return {
    ...typed,
    what: isPackage ? ('package' as const) : values.kind,
    errors,
    choose,
    submit,
    wentIn,
    ...added,
  };
}

export type ItemForm = ReturnType<typeof useItemForm>;
