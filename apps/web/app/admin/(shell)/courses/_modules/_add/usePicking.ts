'use client';

import { useState } from 'react';
import type { LibraryPick } from '../../_library/pick/find-items';
import { nextKey, type Draft, type DraftItem } from '../draft';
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

interface PickingOptions {
  draft: Draft;
  form: Pick<AddForm, 'wentIn' | 'isFresh'>;
  onSave: (item: DraftItem) => void;
}

/** Adding from the library. The dialog stays open for the next lesson. */
export function usePicking({ draft, form, onSave }: PickingOptions) {
  const [last, setLast] = useState<string | null>(null);
  const pick = (picked: LibraryPick) => {
    onSave(itemFrom(picked, nextKey(draft)));
    form.wentIn(picked.title);
    setLast(picked.id);
  };
  return { pick, added: form.isFresh ? last : null };
}

export type Picking = ReturnType<typeof usePicking>;
