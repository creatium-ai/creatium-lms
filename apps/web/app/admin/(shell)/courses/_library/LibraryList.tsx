'use client';

import { BookIcon, Button, EmptyState, Notice, SearchIcon } from '@open-lms/maker-ui';
import { useEffect, useRef, type JSX } from 'react';
import { useListNavigation, usePreviousPage } from '../../../_list/navigation';
import { Pager } from '../../../_list/Pager';
import { useCleanAddress, usePaging, type Paging } from '../../../_list/paging';
import { ProblemCard } from '../../../_list/ProblemCard';
import { searchable } from '../../../_list/search-state';
import { Results } from '../../../_list/styles';
import { ActionLink, Card, VisuallyHidden } from '../../../_ui/parts';
import { OWN_PATH } from '../_list/list-state';
import { ListStack } from '../_list/styles';
import type { AskItem } from './change/ItemMenu';
import { itemsText, LIBRARY_COPY as C, showAllText } from './copy';
import {
  ARCHIVED_PATH,
  isFiltered,
  LIBRARY_LIST_ID,
  LIBRARY_PATH,
  LIBRARY_TRAIL,
  libraryHref,
  type LibraryState,
} from './library-state';
import { LibraryGrid } from './LibraryGrid';
import { LibraryToolbar } from './LibraryToolbar';
import type { LibraryCard, LibraryView } from './load';
import * as S from './styles';

type Items = Extract<LibraryView, { kind: 'rows' }>;

/** Nothing is offered, or nothing was archived: each says the way to the other. */
function Nothing({ archived, hasArchived }: { archived: boolean; hasArchived?: boolean }) {
  return archived ? (
    <EmptyState
      icon={<BookIcon />}
      title={C.noneArchivedTitle}
      body={C.noneArchivedBody}
      action={<ActionLink href={LIBRARY_PATH}>{C.back}</ActionLink>}
    />
  ) : (
    <EmptyState
      icon={<BookIcon />}
      title={C.emptyTitle}
      body={C.emptyBody}
      action={
        hasArchived ? <ActionLink href={ARCHIVED_PATH}>{C.seeArchived}</ActionLink> : undefined
      }
    />
  );
}

function Empty({ view: { state, hasArchived } }: { view: LibraryView }): JSX.Element {
  if (state.after !== null) {
    const start = libraryHref({ ...state, after: null });
    return (
      <EmptyState
        icon={<BookIcon />}
        title={C.pastEndTitle}
        body={C.pastEndBody}
        action={<ActionLink href={start}>{C.firstPage}</ActionLink>}
      />
    );
  }
  return isFiltered(state) ? (
    <EmptyState
      icon={<SearchIcon />}
      title={C.noMatchTitle}
      body={C.noMatchBody}
      action={<ActionLink href={LIBRARY_PATH}>{C.clear}</ActionLink>}
    />
  ) : (
    <Nothing archived={state.archived} hasArchived={hasArchived} />
  );
}

interface ShownProps {
  view: LibraryView;
  busy: boolean;
  onAsk: AskItem;
}

/** What stands where the list goes: the items, that there are none, or why they are missing. */
function Shown({ view, busy, onAsk }: ShownProps): JSX.Element {
  if (view.kind === 'problem') {
    return (
      <div role="alert">
        <ProblemCard problem={view.problem} rows={C.rows} clearHref={LIBRARY_PATH} />
      </div>
    );
  }
  return view.rows.length > 0 ? (
    <LibraryGrid items={view.rows} archived={view.state.archived} {...{ busy, onAsk }} />
  ) : (
    <Card>
      <Empty view={view} />
    </Card>
  );
}

interface PagesProps {
  view: Items;
  pending: boolean;
  paging: Paging<LibraryState>;
}

function Pages({ view, pending, paging }: PagesProps): JSX.Element {
  const { state, next, total } = view;
  const { after } = state;
  const filters = libraryHref({ ...state, after: null });
  const previous = usePreviousPage({ key: LIBRARY_TRAIL, filters, after, next });
  return (
    <Pager
      label={C.pages}
      countText={itemsText(total)}
      onFirstPage={after === null}
      previous={previous}
      next={next}
      pending={pending}
      paging={paging.paging}
      onPage={paging.page}
    />
  );
}

/** The way to the rest: all of them after the first few, then page by page. */
function More({ onShowAll, ...pages }: PagesProps & { onShowAll: () => void }): JSX.Element | null {
  const { view, pending } = pages;
  if (view.state.all) {
    return <Pages {...pages} />;
  }
  return view.next === null ? null : (
    <S.ShowAll>
      <Button variant="secondary" size="lg" loading={pending} onClick={onShowAll}>
        {showAllText(view.total)}
      </Button>
    </S.ShowAll>
  );
}

/** Asks for every item. The button goes away then, so focus moves on to the items. */
function useShowAll(view: LibraryView, paging: Paging<LibraryState>): () => void {
  const asked = useRef(false);
  useEffect(() => {
    if (asked.current && view.state.all) {
      asked.current = false;
      paging.results.current?.focus();
    }
  }, [view, paging.results]);
  return () => {
    asked.current = true;
    paging.change((now) => ({ ...now, all: true }), 'push');
  };
}

function AddressNotice({ view, refused }: { view: Items; refused: boolean }): JSX.Element | null {
  const text = (view.recovered && C.recovered) || (refused && C.refusedSearch);
  return text ? (
    <Notice tone="warning" role="status">
      {text}
    </Notice>
  ) : null;
}

/** A type that has no items still needs the way to another type, and the archive the way out. */
const canSearch = (view: LibraryView): boolean =>
  searchable(view) || view.state.type !== null || view.state.archived;

/** The way to what is assigned on its own, for as long as there is any. */
const Own = ({ isShown }: { isShown: boolean }): JSX.Element | null =>
  isShown ? <S.Own href={OWN_PATH}>{C.own}</S.Own> : null;

export interface LibraryListProps {
  view: LibraryView;
  /** The address asked for a search the API would refuse. */
  refusedSearch: boolean;
  hasOwn: boolean;
  /** An action was chosen from the menu of an item. */
  onAsk: AskItem;
}

/** The library: search and type, the first few items, then all of them when asked for. */
export function LibraryList(props: LibraryListProps): JSX.Element {
  const { view, refusedSearch, hasOwn, onAsk } = props;
  const { state } = view;
  const items = view.kind === 'rows' ? view : null;
  const shown = items && `${itemsText(items.rows.length)} shown.`;
  const { pending, go } = useListNavigation(state, libraryHref);
  const paging = usePaging(view, go, pending);
  const showAll = useShowAll(view, paging);
  useCleanAddress(items !== null && (items.recovered || refusedSearch), libraryHref(state));
  return (
    <ListStack>
      {canSearch(view) ? <LibraryToolbar state={state} go={paging.change} /> : null}
      <Own isShown={hasOwn} />
      {items ? <AddressNotice view={items} refused={refusedSearch} /> : null}
      <Results
        ref={paging.results}
        id={LIBRARY_LIST_ID}
        tabIndex={-1}
        role="region"
        aria-label={C.region}
      >
        <Shown view={view} busy={pending} onAsk={onAsk} />
      </Results>
      {items?.rows.length ? (
        <More view={items} pending={pending} paging={paging} onShowAll={showAll} />
      ) : null}
      <VisuallyHidden role="status">{pending ? C.loading : shown}</VisuallyHidden>
    </ListStack>
  );
}
