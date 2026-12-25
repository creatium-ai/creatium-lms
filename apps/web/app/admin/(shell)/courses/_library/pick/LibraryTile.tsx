'use client';

import type { LibraryKind } from '@open-lms/contracts';
import { CheckIcon } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import type { LinkShown } from '../../../../../_api/link-activity';
import { KindIcon } from '../../_outline/KindIcon';
import { libraryLabel } from '../copy';
import type { LibraryPick } from './find-items';
import { PICK_COPY as C } from './pick-copy';
import * as S from './styles';

/** A link that is more than a page has the icon of what it is. */
const iconOf = ({ kind, activity }: { kind: LibraryKind } & LinkShown) => activity ?? kind;

export interface LibraryTileProps {
  item: LibraryPick;
  isChosen: boolean;
  /** It went in while the popup was open. It can go in again. */
  isAdded: boolean;
  isFull: boolean;
  onToggle: (item: LibraryPick) => void;
}

/** One item of the library: its icon, its title and what it is. Pressing it chooses it. */
export function LibraryTile(props: LibraryTileProps): JSX.Element {
  const { item, isChosen, isAdded, isFull, onToggle } = props;
  const { title, content } = item;
  const label = libraryLabel(content);
  const kind = isAdded ? C.addedKind(label) : label;
  return (
    <li>
      <S.Tile
        type="button"
        aria-pressed={isChosen}
        aria-label={`${title}, ${kind}`}
        disabled={isFull && !isChosen}
        onClick={() => onToggle(item)}
      >
        <S.Icon data-icon>
          {isChosen ? <CheckIcon size={18} /> : <KindIcon kind={iconOf(content)} />}
        </S.Icon>
        <S.Words>
          {/* A long title is cut after two lines. */}
          <S.Name title={title}>{title}</S.Name>
          <S.Quiet>{kind}</S.Quiet>
        </S.Words>
      </S.Tile>
    </li>
  );
}
