'use client';

import { MAX_SEARCH_LENGTH } from '@open-lms/contracts';
import { Select } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { ListSearch } from '../../../_list/ListSearch';
import type { Navigate } from '../../../_list/navigation';
import { searchable } from '../../../_list/search-state';
import { Find, Status, Toolbar } from '../_list/styles';
import { LIBRARY_COPY as C, PLACES } from './copy';
import { KindPills } from './KindPills';
import { isPackageLibraryType, withFilters, type LibraryState } from './library-state';
import type { LibraryView } from './load';

export interface LibraryToolbarProps {
  view: LibraryView;
  go: Navigate<LibraryState>;
  hasOwn: boolean;
}

/** An empty filtered view still provides a way to another type or scope. */
const hasFilters = (view: LibraryView, hasOwn: boolean): boolean =>
  hasOwn ||
  view.hasPackageItems === true ||
  searchable(view) ||
  view.state.type !== null ||
  view.state.archived;

const hasPackageTypes = ({ hasPackageItems, kind, state }: LibraryView): boolean =>
  hasPackageItems === true || (kind === 'rows' && isPackageLibraryType(state.type));

/** The types, what is offered or was archived, and the search. Each change is a new address, starting again with the first few. */
export function LibraryToolbar({ view, go, hasOwn }: LibraryToolbarProps): JSX.Element | null {
  if (!hasFilters(view, hasOwn)) {
    return null;
  }
  const { state } = view;
  return (
    <Toolbar role="search" aria-label={C.list}>
      <KindPills
        shown={state.type}
        q={state.q}
        hasOwn={hasOwn}
        hasPackageItems={hasPackageTypes(view)}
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
