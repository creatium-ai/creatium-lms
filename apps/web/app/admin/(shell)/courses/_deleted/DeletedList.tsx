'use client';

import { MAX_SEARCH_LENGTH } from '@open-lms/contracts';
import { BookIcon, EmptyState, Notice, SearchIcon } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { ListSearch } from '../../../_list/ListSearch';
import { useListNavigation, type Navigate } from '../../../_list/navigation';
import { useCleanAddress, usePaging } from '../../../_list/paging';
import { PastEnd } from '../../../_list/PastEnd';
import { ProblemCard } from '../../../_list/ProblemCard';
import { searchable, type SearchState } from '../../../_list/search-state';
import { SearchPager } from '../../../_list/SearchPager';
import { ListStack, Results } from '../../../_list/styles';
import { ActionLink, Card, VisuallyHidden } from '../../../_ui/parts';
import { ListCard } from '../../people/_list/row-styles';
import { COURSES_PATH } from '../_list/list-state';
import { countText, DELETED_COPY as C } from './copy';
import { DELETED_PATH, DELETED_TRAIL, deletedHref } from './deleted-state';
import { DeletedRows } from './DeletedRows';
import type { DeletedView } from './load';
import * as S from './styles';
import type { DeletedChanges } from './useDeletedChanges';

function Empty({ q, after }: SearchState): JSX.Element {
  if (after !== null) {
    return <PastEnd icon={<BookIcon />} href={deletedHref({ q, after: null })} />;
  }
  return q === null ? (
    <EmptyState
      icon={<BookIcon />}
      title={C.emptyTitle}
      body={C.emptyBody}
      action={<ActionLink href={COURSES_PATH}>{C.back}</ActionLink>}
    />
  ) : (
    <EmptyState
      icon={<SearchIcon />}
      title={C.noMatchTitle}
      body={C.noMatchBody}
      action={<ActionLink href={DELETED_PATH}>{C.clear}</ActionLink>}
    />
  );
}

interface ShownProps {
  view: DeletedView;
  pending: boolean;
  changes: DeletedChanges;
}

/** What stands where the list goes: the courses, that there are none, or why they are missing. */
function Shown({ view, pending, changes }: ShownProps): JSX.Element {
  if (view.kind === 'problem') {
    return (
      <div role="alert">
        <ProblemCard problem={view.problem} rows={C.rows} clearHref={DELETED_PATH} />
      </div>
    );
  }
  return view.rows.length > 0 ? (
    <ListCard>
      <DeletedRows courses={view.rows} {...{ pending, changes }} />
    </ListCard>
  ) : (
    <Card>
      <Empty {...view.state} />
    </Card>
  );
}

function AddressNotice({ view, refused }: { view: DeletedView; refused: boolean }) {
  const recovered = view.kind === 'rows' && view.recovered;
  const text = (recovered && C.recovered) || (refused && C.refusedSearch);
  return text ? (
    <Notice tone="warning" role="status">
      {text}
    </Notice>
  ) : null;
}

const Search = ({ q: query, change }: { q: string | null; change: Navigate<SearchState> }) => (
  <S.Search>
    <ListSearch
      query={query}
      onQuery={(q) => change(() => ({ q, after: null }), 'replace')}
      label={C.search}
      placeholder={C.searchHint}
      maxLength={MAX_SEARCH_LENGTH}
      size="md"
      spokenHint
    />
  </S.Search>
);

export interface DeletedListProps {
  view: DeletedView;
  /** The address asked for a search the API would refuse. */
  refusedSearch: boolean;
  changes: DeletedChanges;
}

/** The deleted courses with their search and pages. */
export function DeletedList({ view, refusedSearch, changes }: DeletedListProps): JSX.Element {
  const { state } = view;
  const rows = view.kind === 'rows' ? view : null;
  const { pending, go } = useListNavigation(state, deletedHref);
  const paging = usePaging(view, go, pending);
  useCleanAddress(rows !== null && (rows.recovered || refusedSearch), deletedHref(state));
  return (
    <ListStack>
      {searchable(view) ? <Search q={state.q} change={paging.change} /> : null}
      <AddressNotice view={view} refused={refusedSearch} />
      <Results ref={paging.results} tabIndex={-1} role="region" aria-label={C.region}>
        <Shown {...{ view, pending, changes }} />
      </Results>
      {rows?.rows.length ? (
        <SearchPager
          label={C.pages}
          countText={countText(rows.rows.length)}
          trail={DELETED_TRAIL}
          hrefOf={deletedHref}
          next={rows.next}
          {...{ state, pending, paging }}
        />
      ) : null}
      <VisuallyHidden role="status">{pending ? C.loading : null}</VisuallyHidden>
    </ListStack>
  );
}
