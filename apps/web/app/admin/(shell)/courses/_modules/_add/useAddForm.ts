'use client';

import { useEffect, useRef, useState } from 'react';
import type { FieldErrors } from '../../_form/course-form';
import { fieldId, focusFirst } from '../../_form/useCourseForm';
import { nextKey, type Draft, type DraftItem } from '../draft';
import { SAID } from '../editor-copy';
import { checkItem, type ItemValues } from '../item-form';
import {
  addressError,
  asKind,
  canBeFile,
  completed,
  isBlank,
  setAside,
  shownOf,
  startOf,
  switchedTo,
  typedIn,
  type Adding,
  type Format,
  type Way,
} from './adding';
import { isLinked, type Choice, type LinkedKind } from './choices';

/** How long the button says "Added". */
const ADDED_MS = 2000;

/** What was said each time lessons went in while the dialog was open, and that the last just did. */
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
  const wentIn = (titles: readonly string[]) => {
    const [title = ''] = titles;
    const said = titles.length > 1 ? SAID.addedAll(titles.length) : SAID.added(title, into);
    // Another module can be chosen afterwards, and that is not where this one went.
    setAdded((before) => [...before, said]);
    setFresh(true);
  };
  return { added, isFresh, wentIn, settle: () => setFresh(false) };
}

export const addressField = (): HTMLElement | null => document.getElementById(fieldId('url'));

export const focusAddress = (): void => addressField()?.focus();

/** What is typed about a new lesson, by link or by embed code. */
function useTyped(kind: LinkedKind) {
  const [adding, setAdding] = useState<Adding>(() => startOf(kind));
  const [isUpload, setUpload] = useState(false);
  const aside = useRef<Partial<Record<Format, string>>>({});
  const switchFormat = (format: Format) => {
    aside.current[adding.format] = setAside(adding);
    setAdding((now) => switchedTo(now, format, aside.current[format] ?? ''));
  };
  return {
    adding,
    isUpload,
    set: (change: Partial<ItemValues>) => setAdding((now) => typedIn(now, change)),
    choose: (kind: LinkedKind) => {
      setUpload(false);
      setAdding((now) => asKind(now, kind));
    },
    setFile: (isFile: boolean) => setAdding((now) => ({ ...now, isFile })),
    switchTo: (way: Way) => {
      setUpload(way === 'upload');
      if (way !== 'upload' && way !== adding.format) {
        switchFormat(way);
      }
    },
    startNext: () => {
      aside.current = {};
      setAdding((now) => startOf(now.kind, now.format));
      focusAddress();
    },
  };
}

function errorsOf(adding: Adding, errors: FieldErrors): FieldErrors {
  return errors.url ? { ...errors, url: addressError(adding, errors.url) } : errors;
}

/** What was wrong at the last press. About an address it is said until that one is changed. */
function useErrors(address: string) {
  const [failed, setFailed] = useState<{ errors: FieldErrors; address: string }>({
    errors: {},
    address: '',
  });
  const { errors } = failed;
  // After the fields are drawn: the one to fix can be in a part that opens for it.
  useEffect(() => focusFirst(errors), [errors]);
  return {
    errors: failed.address === address ? errors : { ...errors, url: undefined },
    setErrors: (errors: FieldErrors) => setFailed({ errors, address }),
  };
}

/** The lesson as it goes in, whose settings are shown, while the field keeps what was typed. */
function read(adding: Adding) {
  const next = completed(adding);
  const whole = shownOf(next);
  const values = { ...whole, url: adding.filled.values.url };
  return { whole, values, isFileAsked: canBeFile(next) };
}

export interface AddFormOptions {
  draft: Draft;
  /** The step the dialog opens at. */
  start: Choice | null;
  /** What the module it goes to is called. */
  into: string;
  onSave: (item: DraftItem) => void;
}

/** A new lesson that is somewhere already: what is typed, what is wrong with it, and adding it. */
export function useAddForm({ draft, start, into, onSave }: AddFormOptions) {
  const { adding, startNext, ...typed } = useTyped(isLinked(start) ? start : 'link');
  const { errors, setErrors } = useErrors(adding.filled.values.url);
  const submitted = useRef<Adding | null>(null);
  const added = useAdded(into);
  const { whole, values, isFileAsked } = read(adding);

  const submit = () => {
    // A second press while it says "Added" is a double click, not a form sent empty.
    if (submitted.current === adding || (added.isFresh && isBlank(values))) {
      return focusAddress();
    }
    const checked = checkItem(whole, null, nextKey(draft));
    setErrors(checked.ok ? {} : errorsOf(adding, checked.errors));
    if (checked.ok) {
      submitted.current = adding;
      onSave(checked.item);
      // Ready for the next one, as several usually go in at once.
      startNext();
      added.wentIn([checked.item.title]);
    }
  };
  const afresh =
    <Value>(change: (value: Value) => void) =>
    (value: Value) => {
      setErrors({});
      change(value);
    };
  return {
    ...typed,
    ...added,
    choose: afresh(typed.choose),
    switchTo: afresh(typed.switchTo),
    kind: adding.kind,
    format: adding.format,
    isRecognized: adding.filled.embed !== undefined,
    canBeFile: isFileAsked,
    values,
    errors,
    submit,
  };
}

export type AddForm = ReturnType<typeof useAddForm>;
