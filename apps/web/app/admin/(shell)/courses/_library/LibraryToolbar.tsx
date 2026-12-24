'use client';

import { LibraryKind, MAX_SEARCH_LENGTH } from '@open-lms/contracts';
import type { JSX } from 'react';
import { ListSearch } from '../../../_list/ListSearch';
import type { Navigate } from '../../../_list/navigation';
import { Find, Pills, Toolbar } from '../_list/styles';
import { KIND_FILTERS, LIBRARY_COPY as C } from './copy';
import { withFilters, type LibraryState } from './library-state';

const ANY = 'any';
const OPTIONS = [{ value: ANY, label: C.anyType }, ...KIND_FILTERS];
const kindOf = (value: string): LibraryKind | null => LibraryKind.safeParse(value).data ?? null;

export interface LibraryToolbarProps {
  state: LibraryState;
  go: Navigate<LibraryState>;
}

/** The types and the search. Each change is a new address, starting again with the first few. */
export function LibraryToolbar({ state, go }: LibraryToolbarProps): JSX.Element {
  return (
    <Toolbar role="search" aria-label={C.list}>
      <Pills
        aria-label={C.type}
        options={OPTIONS}
        value={state.type ?? ANY}
        onChange={(value) => go((asked) => withFilters(asked, { type: kindOf(value) }), 'push')}
      />
      <Find data-alone>
        <ListSearch
          query={state.q}
          onQuery={(q) => go((asked) => withFilters(asked, { q }), 'replace')}
          label={C.search}
          placeholder={C.search}
          maxLength={MAX_SEARCH_LENGTH}
          spokenHint
        />
      </Find>
    </Toolbar>
  );
}
