'use client';

import type { LibraryKind } from '@open-lms/contracts';
import { useRef, useState } from 'react';
import type { Failure } from '../_actions/outcome';
import { filledIn, type Filled } from '../_form/link-shown';
import { useLinkDefaults } from '../_form/use-link-defaults';
import { addItemAction } from './actions';
import type { AddItemResult } from './add-item';
import type { ChangeItemResult } from './change/change-item';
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

function useValues(initial: ItemValues, isNew: boolean) {
  const [filled, setFilled] = useState<Filled<ItemValues>>({ values: initial });
  const [errors, setErrors] = useState<ItemErrors>({});
  const link = useLinkDefaults(isNew);
  const set = (change: Partial<ItemValues>) => {
    link.note(change);
    setFilled((now) => filledIn(now, change));
  };
  return { values: link.shown(filled.values), set, errors, setErrors };
}

type Sent = AddItemResult | ChangeItemResult;

export interface ItemFormOptions {
  initial: ItemValues;
  /** Left out for an item that is there already: it stays what it is. */
  isNew?: boolean;
  send: (values: ItemValues) => Promise<Sent>;
  onSaved: (title: string) => void;
}

/** The state of the form: what is typed, what is wrong, and sending it once. */
export function useItemForm({ initial, isNew = false, send, onSaved }: ItemFormOptions) {
  const { values, set, errors, setErrors } = useValues(initial, isNew);
  const [problem, setProblem] = useState<Failure | null>(null);
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);

  const finish = (result: Sent) => {
    if (result.kind === 'added' || result.kind === 'changed') {
      onSaved(result.title);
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
    finish(await send(values).catch((): Sent => ({ kind: 'unreachable' })));
  };

  return { values, set, errors, problem, busy, submit };
}

export type ItemForm = ReturnType<typeof useItemForm>;

export const useAddItem = (kind: LibraryKind, onAdded: (title: string) => void): ItemForm =>
  useItemForm({
    initial: { ...EMPTY_ITEM, kind },
    isNew: true,
    send: addItemAction,
    onSaved: onAdded,
  });
