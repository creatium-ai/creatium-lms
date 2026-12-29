'use client';

import { Menu } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import type { LibraryCard } from '../load';
import { CardMenu } from '../styles';
import { actionsFor, CHANGE_COPY as C } from './change-copy';

/** What can be asked about an item of the library. */
export type ItemAsk = 'edit' | 'archive' | 'restore';
export type AskItem = (kind: ItemAsk, item: LibraryCard) => void;

export interface ItemMenuProps {
  item: LibraryCard;
  archived: boolean;
  onAsk: AskItem;
}

/** The actions of an item. A type newer than this build has no form here, but can be put away. */
export function ItemMenu({ item, archived, onAsk }: ItemMenuProps): JSX.Element {
  const asks: ItemAsk[] = [
    ...(item.content || item.pageId || item.assessment ? (['edit'] as const) : []),
    archived ? 'restore' : 'archive',
  ];
  return (
    <CardMenu>
      <Menu
        label={actionsFor(item.title)}
        items={asks.map((kind) => ({
          id: kind,
          label: C[kind],
          danger: kind === 'archive',
          onSelect: () => onAsk(kind, item),
        }))}
      />
    </CardMenu>
  );
}
