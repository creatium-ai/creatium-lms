'use client';

import { MAX_SEARCH_LENGTH } from '@open-lms/contracts';
import { Select } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { ListSearch } from '../../../_list/ListSearch';
import type { Navigate } from '../../../_list/navigation';
import { Find, Status, Toolbar } from '../_list/styles';
import { LIBRARY_COPY as C, PLACES } from './copy';
import { KindPills } from './KindPills';
import { withFilters, type LibraryState } from './library-state';

export interface LibraryToolbarProps {
  state: LibraryState;
  go: Navigate<LibraryState>;
  hasOwn: boolean;
}

/** The types, what is offered or was archived, and the search. Each change is a new address, starting again with the first few. */
export function LibraryToolbar({ state, go, hasOwn }: LibraryToolbarProps): JSX.Element {
  return (
    <Toolbar role="search" aria-label={C.list}>
      <KindPills
        shown={state.type}
        q={state.q}
        hasOwn={hasOwn}
        onKind={(type) => go((asked) => withFilters(asked, { type }), 'push')}
      />
      <Find data-short="">
        <Status>
          <Select
            aria-label={C.show}
            options={PLACES}
            value={state.archived ? 'archived' : 'offered'}
            active={state.archived}
            onChange={(value) =>
              go((asked) => withFilters(asked, { archived: value === 'archived' }), 'push')
            }
          />
        </Status>
        <ListSearch
          query={state.q}
          onQuery={(q) => go((asked) => withFilters(asked, { q }), 'replace')}
          label={C.search}
          placeholder={C.search}
          maxLength={MAX_SEARCH_LENGTH}
          size="md"
          spokenHint
        />
      </Find>
    </Toolbar>
  );
}
