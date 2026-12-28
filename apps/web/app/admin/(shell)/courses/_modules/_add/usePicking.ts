'use client';

import { useState } from 'react';
import type { LibraryPick } from '../../_library/pick/find-items';
import { emptyModule, nextKey, type Draft, type DraftItem } from '../draft';
import type { AddForm } from './useAddForm';

const itemFrom = ({ id, title, description, content }: LibraryPick, key: string): DraftItem => ({
  key,
  id: null,
  title,
  description,
  content,
  started: false,
  libraryItemId: id,
});

/** Each with a key of its own, that nothing in the draft or before it in the list has. */
function itemsFrom(picks: readonly LibraryPick[], draft: Draft): DraftItem[] {
  return picks.reduce<DraftItem[]>((items, picked) => {
    const taken = { ...emptyModule('chosen'), items };
    return [...items, itemFrom(picked, nextKey([...draft, taken]))];
  }, []);
}

const focusFirstTile = (): void =>
  document.querySelector<HTMLElement>('[data-library] li > button')?.focus();

interface PickingOptions {
  draft: Draft;
  /** How many more fit in the module. */
  room: number;
  form: Pick<AddForm, 'wentIn' | 'isFresh' | 'settle'>;
  onSave: (item: DraftItem) => void;
}

/** Choosing from the library, and adding what is chosen. The dialog stays open for the next. */
export function usePicking({ draft, room, form, onSave }: PickingOptions) {
  const [chosen, setChosen] = useState<readonly LibraryPick[]>([]);
  const [added, setAdded] = useState<readonly string[]>([]);
  const toggle = (item: LibraryPick) => {
    // "Added" on the button is about what went in before.
    form.settle();
    setChosen((now) => {
      const others = now.filter(({ id }) => id !== item.id);
      return others.length < now.length ? others : [...now, item];
    });
  };
  const add = () => {
    if (chosen.length > room) {
      return;
    }
    const going = chosen;
    if (going.length > 0) {
      itemsFrom(going, draft).forEach(onSave);
      form.wentIn(going.map(({ title }) => title));
      setAdded((before) => [...before, ...going.map(({ id }) => id)]);
      setChosen([]);
    } else if (!form.isFresh) {
      // Nothing is chosen yet, and it is not the second press of a double click.
      focusFirstTile();
    }
  };
  return {
    chosen,
    added,
    toggle,
    add,
    room,
    overLimit: chosen.length > room,
    isFull: chosen.length >= room,
  };
}

export type Picking = ReturnType<typeof usePicking>;
