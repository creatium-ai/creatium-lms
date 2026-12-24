'use client';

import type { LibraryKind } from '@open-lms/contracts';
import { useRef, useState } from 'react';
import type { Failure } from '../_actions/outcome';
import { filledIn, type Filled } from '../_form/link-shown';
import { addItemAction } from './actions';
import type { AddItemResult } from './add-item';
import { ITEM_FIELDS, type ItemField } from './copy';
import { checkItem, EMPTY_ITEM, type ItemErrors, type ItemValues } from './item-form';

export const itemFieldId = (field: ItemField): string => `library-item-${field}`;

/** Puts focus on the first field an error names, in the order the form shows them. */
function focusFirst(errors: ItemErrors): void {
  const first = ITEM_FIELDS.find((field) => errors[field] !== undefined);
  if (first) {
    window.requestAnimationFrame(() => document.getElementById(itemFieldId(first))?.focus());
  }
}

const send = (values: ItemValues): Promise<AddItemResult> =>
  addItemAction(values).catch((): AddItemResult => ({ kind: 'unreachable' }));

function useValues(kind: LibraryKind) {
  const [filled, setFilled] = useState<Filled<ItemValues>>({ values: { ...EMPTY_ITEM, kind } });
  const [errors, setErrors] = useState<ItemErrors>({});
  const set = (change: Partial<ItemValues>) => setFilled((now) => filledIn(now, change));
  return { values: filled.values, set, errors, setErrors };
}

/** The state of the form: what is typed, what is wrong, and sending it once. */
export function useAddItem(kind: LibraryKind, onAdded: (title: string) => void) {
  const { values, set, errors, setErrors } = useValues(kind);
  const [problem, setProblem] = useState<Failure | null>(null);
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);

  const finish = (result: AddItemResult) => {
    if (result.kind === 'added') {
      onAdded(result.title);
      return;
    }
    sending.current = false;
    setBusy(false);
    if (result.kind === 'invalid') {
      setErrors(result.errors);
      focusFirst(result.errors);
    } else {
      setProblem(result);
    }
  };

  const submit = async () => {
    // A second Enter lands before the first render that shows the button as busy.
    if (sending.current) {
      return;
    }
    const checked = checkItem(values);
    setProblem(null);
    setErrors(checked.ok ? {} : checked.errors);
    if (!checked.ok) {
      focusFirst(checked.errors);
      return;
    }
    sending.current = true;
    setBusy(true);
    finish(await send(values));
  };

  return { values, set, errors, problem, busy, submit };
}

export type ItemForm = ReturnType<typeof useAddItem>;
