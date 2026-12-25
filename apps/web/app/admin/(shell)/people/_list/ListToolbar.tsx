'use client';

import { PEOPLE_LIMITS } from '@open-lms/contracts';
import type { JSX } from 'react';
import { ListSearch } from '../../../_list/ListSearch';
import { PeopleFilter } from './PeopleFilter';
import { withFilters, type Filters, type ListState } from './list-state';
import type { Navigate } from './navigation';
import * as S from './styles';

export interface ListToolbarProps {
  state: ListState;
  go: Navigate;
}

/** One search and one menu. Each change is a new address, starting again at the first page. */
export function ListToolbar({ state, go }: ListToolbarProps): JSX.Element {
  const filter = (change: Partial<Filters>): void =>
    go((asked) => withFilters(asked, change), 'push');
  return (
    <S.Toolbar role="search" aria-label="People">
      <ListSearch
        query={state.q}
        onQuery={(q) => go((asked) => withFilters(asked, { q }), 'replace')}
        label="Search people by name or email"
        placeholder="Search people"
        maxLength={PEOPLE_LIMITS.search}
        spokenHint
      />
      <PeopleFilter role={state.role} status={state.status} onFilter={filter} />
    </S.Toolbar>
  );
}
