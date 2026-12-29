'use client';

import { Menu, type MenuEntry } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { openFile } from '../../_lesson-file/open-file';
import type { LibraryCard } from '../load';
import { CardMenu } from '../styles';
import { actionsFor, CHANGE_COPY as C } from './change-copy';

/** What can be asked about an item of the library. */
export type ItemAsk = 'edit' | 'replace' | 'archive' | 'restore';
export type AskItem = (kind: ItemAsk, item: LibraryCard) => void;

export interface ItemMenuProps {
  item: LibraryCard;
  archived: boolean;
  onAsk: AskItem;
}

/** A file can be looked at, and another one put in its place. */
function fileEntries({ item, onAsk }: ItemMenuProps): MenuEntry[] {
  const { content } = item;
  return content?.kind === 'file'
    ? [
        { id: 'open', label: C.open, onSelect: () => openFile(content.file.fileId) },
        { id: 'replace', label: C.replace, onSelect: () => onAsk('replace', item) },
      ]
    : [];
}

/** The actions of an item. A type newer than this build has no form here, but can be put away. */
export function ItemMenu(props: ItemMenuProps): JSX.Element {
  const { item, archived, onAsk } = props;
  const entry = (kind: ItemAsk): MenuEntry => ({
    id: kind,
    label: C[kind],
    danger: kind === 'archive',
    onSelect: () => onAsk(kind, item),
  });
  return (
    <CardMenu>
      <Menu
        label={actionsFor(item.title)}
        items={[
          ...(item.content || item.pageId || item.assessment ? [entry('edit')] : []),
          ...fileEntries(props),
          entry(archived ? 'restore' : 'archive'),
        ]}
      />
    </CardMenu>
  );
}
