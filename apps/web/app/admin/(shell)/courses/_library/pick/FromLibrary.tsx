'use client';

import { MAX_SEARCH_LENGTH } from '@open-lms/contracts';
import { Button, Notice, SearchField, Select } from '@open-lms/maker-ui';
import { useEffect, useRef, type JSX, type ReactNode, type Ref } from 'react';
import { VisuallyHidden } from '../../../../_ui/parts';
import { itemsText, KIND_FILTERS, LIBRARY_COPY } from '../copy';
import type { LibraryPick } from './find-items';
import { LibraryTile } from './LibraryTile';
import { findFailed, PICK_COPY as C } from './pick-copy';
import * as S from './styles';
import { useLibraryItems, type LibraryItems } from './useLibraryItems';

const ANY = 'any';
const KINDS = [{ value: ANY, label: C.anyKind }, ...KIND_FILTERS];

export interface FromLibraryProps {
  chosen: readonly LibraryPick[];
  /** The author pressed an item: it is chosen, or no longer. */
  onToggle: (item: LibraryPick) => void;
  /** The ids of what went in while the popup was open. */
  added?: readonly string[];
  /** No more fits where it would go than what is chosen. */
  isFull?: boolean;
  /** Where it goes, when that can be chosen. */
  into?: ReactNode;
}

interface FoundProps extends FromLibraryProps {
  found: LibraryItems;
  at: Ref<HTMLUListElement>;
}

function Found({ found, at, ...props }: FoundProps): JSX.Element | null {
  const { items, loading, failure } = found;
  const { chosen, onToggle, added = [], isFull = false } = props;
  if (items.length > 0) {
    return (
      <S.Items ref={at} tabIndex={-1} aria-label={C.list} aria-busy={loading || undefined}>
        {items.map((item) => (
          <LibraryTile
            key={item.id}
            item={item}
            isChosen={chosen.some(({ id }) => id === item.id)}
            isAdded={added.includes(item.id)}
            isFull={isFull}
            onToggle={onToggle}
          />
        ))}
      </S.Items>
    );
  }
  if (loading) {
    // The status line below says it to a screen reader.
    return <S.Nothing aria-hidden>{C.loading}</S.Nothing>;
  }
  const isAll = found.search === '' && found.kind === null;
  return failure ? null : <S.Nothing>{isAll ? C.empty : C.none}</S.Nothing>;
}

function Failed({ found }: { found: LibraryItems }): JSX.Element | null {
  const again = (
    <Button size="sm" variant="secondary" onClick={found.retry}>
      {C.retry}
    </Button>
  );
  return found.failure ? (
    <Notice tone="warning" role="alert" action={again}>
      {findFailed(found.failure)}
    </Notice>
  ) : null;
}

/** "Show more" goes away with the last page, so focus moves to the list it was under. */
function useFocusOnLastPage(next: string | null) {
  const list = useRef<HTMLUListElement>(null);
  const before = useRef(next);
  useEffect(() => {
    if (before.current !== null && next === null && document.activeElement === document.body) {
      list.current?.focus();
    }
    before.current = next;
  }, [next]);
  return list;
}

const shownText = ({ loading, items }: LibraryItems): string =>
  loading ? C.loading : `${itemsText(items.length)} shown.`;

function Tools({ found, into }: { found: LibraryItems; into: ReactNode }): JSX.Element {
  return (
    <S.Tools>
      <SearchField
        aria-label={C.search}
        placeholder={C.search}
        size="md"
        maxLength={MAX_SEARCH_LENGTH}
        debounceMs={350}
        onChange={found.find}
      />
      <Select
        aria-label={LIBRARY_COPY.type}
        options={KINDS}
        value={found.kind ?? ANY}
        active={found.kind !== null}
        onChange={(value) =>
          found.filter(KIND_FILTERS.find((kind) => kind.value === value)?.value ?? null)
        }
      />
      {into}
    </S.Tools>
  );
}

/**
 * The library in the "Add lesson" popup: a search, the types and the items that fit them, to
 * choose one or more of. It loads what it shows. Only the items scroll.
 */
export function FromLibrary({ into, ...props }: FromLibraryProps): JSX.Element {
  const found = useLibraryItems();
  const list = useFocusOnLastPage(found.next);
  return (
    <S.Stack>
      <Tools found={found} into={into} />
      {/* Another search or type starts at the top again. */}
      <S.Results key={`${found.kind ?? ANY} ${found.search}`}>
        <Found {...props} found={found} at={list} />
        <Failed found={found} />
        {found.next !== null && found.failure === null ? (
          <Button variant="secondary" loading={found.loading} onClick={found.more}>
            {C.more}
          </Button>
        ) : null}
      </S.Results>
      <VisuallyHidden role="status">{shownText(found)}</VisuallyHidden>
    </S.Stack>
  );
}
