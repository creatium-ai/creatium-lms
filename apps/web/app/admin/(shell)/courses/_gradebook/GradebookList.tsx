'use client';

import { MAX_SEARCH_LENGTH } from '@open-lms/contracts';
import { EmptyState, Notice, SearchIcon, UsersIcon } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { ListSearch } from '../../../_list/ListSearch';
import { useListNavigation, type Navigate } from '../../../_list/navigation';
import { useCleanAddress, usePaging } from '../../../_list/paging';
import { PastEnd } from '../../../_list/PastEnd';
import { ProblemCard } from '../../../_list/ProblemCard';
import { SearchPager } from '../../../_list/SearchPager';
import { searchable, type SearchState } from '../../../_list/search-state';
import * as S from '../../../_list/styles';
import { ActionLink, Card, VisuallyHidden } from '../../../_ui/parts';
import { gradebookHref } from './address';
import { GRADEBOOK_COPY as C, peopleText } from './copy';
import { GradesTable } from './GradesTable';
import type { GradebookView } from './load';

type Book = Extract<GradebookView, { kind: 'book' }>;

export interface GradebookListProps {
  courseId: string;
  book: Book;
  refusedSearch: boolean;
}

function Empty({ courseId, state }: { courseId: string; state: SearchState }): JSX.Element {
  if (state.after !== null) {
    return (
      <PastEnd icon={<UsersIcon />} href={gradebookHref(courseId, { ...state, after: null })} />
    );
  }
  return state.q === null ? (
    <EmptyState icon={<UsersIcon />} title={C.nobody} body={C.nobodyBody} />
  ) : (
    <EmptyState
      icon={<SearchIcon />}
      title={C.noMatch}
      action={
        <ActionLink href={gradebookHref(courseId, { q: null, after: null })}>{C.clear}</ActionLink>
      }
    />
  );
}

/** What stands where the table goes: the people, that there are none, or why they are missing. */
function Shown({ courseId, book, busy }: { courseId: string; book: Book; busy: boolean }) {
  const { list, lessons, categories, enabled } = book;
  if (list.kind === 'problem') {
    return (
      <div role="alert">
        <ProblemCard
          problem={list.problem}
          rows="grades"
          clearHref={gradebookHref(courseId, { q: null, after: null })}
        />
      </div>
    );
  }
  return list.rows.length > 0 ? (
    <GradesTable {...{ courseId, lessons, categories, enabled, busy }} rows={list.rows} />
  ) : (
    <Card>
      <Empty courseId={courseId} state={list.state} />
    </Card>
  );
}

function Search({ state, go }: { state: SearchState; go: Navigate<SearchState> }): JSX.Element {
  return (
    <div role="search" aria-label={C.title}>
      <ListSearch
        query={state.q}
        onQuery={(q) => go(() => ({ q, after: null }), 'replace')}
        label={C.search}
        placeholder={C.placeholder}
        maxLength={MAX_SEARCH_LENGTH}
        spokenHint
      />
    </div>
  );
}

function noticeOf({ list }: Book, refusedSearch: boolean): string | null {
  if (list.kind !== 'rows') {
    return null;
  }
  if (list.recovered) {
    return C.recovered;
  }
  return refusedSearch ? C.refused : null;
}

/** The search, one page of people with their scores, and the way to the next. */
export function GradebookList(props: GradebookListProps): JSX.Element {
  const { courseId, book, refusedSearch } = props;
  const { list } = book;
  const { state } = list;
  const hrefOf = (asked: SearchState) => gradebookHref(courseId, asked);
  const { pending, go } = useListNavigation(state, hrefOf);
  const paging = usePaging(list, go, pending);
  const notice = noticeOf(book, refusedSearch);
  useCleanAddress(notice !== null, hrefOf(state));
  const rows = list.kind === 'rows' ? list.rows.length : 0;
  return (
    <S.ListStack>
      {searchable(list) ? <Search state={state} go={paging.change} /> : null}
      {notice === null ? null : (
        <Notice tone="warning" role="status">
          {notice}
        </Notice>
      )}
      <S.Results ref={paging.results} tabIndex={-1} role="region" aria-label={C.title}>
        <Shown courseId={courseId} book={book} busy={pending} />
      </S.Results>
      {list.kind === 'rows' && rows > 0 ? (
        <SearchPager
          label="Pages of the gradebook"
          countText={`${peopleText(rows)} on this page`}
          trail={`lms_gradebook_trail_${courseId}`}
          {...{ state, hrefOf, next: list.next, pending, paging }}
        />
      ) : null}
      <VisuallyHidden role="status">
        {pending ? 'Loading grades.' : `${peopleText(rows)} shown.`}
      </VisuallyHidden>
    </S.ListStack>
  );
}
