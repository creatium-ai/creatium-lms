import { EMPTY_ITEM, type ItemValues } from '../item-form';
import type { LibraryCard } from '../load';
import { itemValuesOf } from './item-values';
import { keepTyped, type Kept } from './keep-typed';
import type { OpenedItem } from './use-newest-version';

export interface MovedItem {
  item: OpenedItem;
  /** What was typed to add it, put on the item as it now is. */
  kept: Kept;
}

export function movedItem(latest: LibraryCard, typed: ItemValues): MovedItem {
  const item = latest as LibraryCard & OpenedItem;
  const empty = { ...EMPTY_ITEM, kind: typed.kind };
  return { item, kept: keepTyped(empty, typed, itemValuesOf(item)) };
}
