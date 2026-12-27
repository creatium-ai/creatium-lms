'use client';

import { useRef, useState } from 'react';
import { newId } from '../../../../_ui/new-id';
import type { Failure } from '../_actions/outcome';
import { filledIn, type Filled } from '../_form/link-shown';
import { useLinkDefaults } from '../_form/use-link-defaults';
import { asVideoLink, pageError } from '../_form/video-page';
import { addItemAction } from './actions';
import { MOST_TRIES } from './tries';
import type { AddItemResult } from './add-item';
import type { ChangeItemResult } from './change/change-item';
import { ITEM_FIELDS, type ItemField, type LinkedKind } from './copy';
import { checkItem, EMPTY_ITEM, type ItemErrors, type ItemValues } from './item-form';

export const itemFieldId = (field: ItemField): string => `library-item-${field}`;

/** Puts focus on the first field an error names, in the order the form shows them. */
function focusFirst(errors: ItemErrors): void {
  const first = ITEM_FIELDS.find((field) => errors[field] !== undefined);
  if (first) {
    window.requestAnimationFrame(() => document.getElementById(itemFieldId(first))?.focus());
  }
}

function useValues(start: ItemValues, isNew: boolean) {
  const [filled, setFilled] = useState<Filled<ItemValues>>({ values: start });
  const [errors, setErrors] = useState<ItemErrors>({});
  const link = useLinkDefaults(isNew);
  const set = (change: Partial<ItemValues>) => {
    link.note(change);
    setFilled((now) => filledIn(now, change));
  };
  const makeLink = () => {
    setFilled(asVideoLink);
    setErrors({});
  };
  const replace = (values: ItemValues) => setFilled({ values });
  return { values: link.shown(filled.values), set, replace, makeLink, errors, setErrors };
}

/** What is wrong with the form. An item can keep a video page it was saved with. */
function wrongWith(values: ItemValues, saved: ItemValues): ItemErrors {
  const checked = checkItem(values);
  return { ...(checked.ok ? {} : checked.errors), ...pageError(values, saved) };
}

type Moved = Extract<AddItemResult, { kind: 'moved' }>;
type Sent = Exclude<AddItemResult, Moved> | ChangeItemResult;

export interface ItemFormOptions {
  initial: ItemValues;
  /** Left out for an item that is there already: it stays what it is. */
  isNew?: boolean;
  /** What the form opens with, when that is not what is saved. */
  start?: ItemValues;
  send: (values: ItemValues) => Promise<Sent>;
  onSaved: (title: string) => void;
}

/** The state of the form: what is typed, what is wrong, and sending it once. */
export function useItemForm(options: ItemFormOptions) {
  const { initial, isNew = false, start = initial, send, onSaved } = options;
  const { values, set, replace, makeLink, errors, setErrors } = useValues(start, isNew);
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
    const wrong = wrongWith(values, initial);
    setProblem(null);
    setErrors(wrong);
    if (Object.keys(wrong).length > 0) {
      focusFirst(wrong);
      return;
    }
    sending.current = true;
    setBusy(true);
    finish(await send(values).catch((): Sent => ({ kind: 'unreachable' })));
  };

  return { values, set, replace, makeLink, errors, problem, busy, submit };
}

export type ItemForm = ReturnType<typeof useItemForm>;

export function useAddItem(
  kind: LinkedKind,
  onAdded: (title: string) => void,
  onMoved: (latest: Moved['latest'], typed: ItemValues) => void,
): ItemForm {
  // Of the item that is being added: the same for every try, so it is added once.
  const [key] = useState(newId);
  const tries = useRef<ItemValues[]>([]);
  return useItemForm({
    initial: { ...EMPTY_ITEM, kind },
    isNew: true,
    send: async (values) => {
      const earlier = tries.current;
      // Kept before it is sent: a try without an answer may have arrived all the same.
      tries.current = [...earlier, values].slice(-MOST_TRIES);
      const result = await addItemAction({ ...values, key }, earlier);
      if (result.kind !== 'moved') {
        return result;
      }
      onMoved(result.latest, values);
      return { kind: 'conflict' };
    },
    onSaved: onAdded,
  });
}
