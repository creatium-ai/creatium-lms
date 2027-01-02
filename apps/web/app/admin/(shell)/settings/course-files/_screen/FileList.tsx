'use client';

import { MAX_SEARCH_LENGTH, type CourseBackup } from '@open-lms/contracts';
import { EmptyState, FileIcon, Notice, SearchIcon } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { ListSearch } from '../../../../_list/ListSearch';
import type { PageLoad } from '../../../../_list/load-page';
import { useListNavigation, type Navigate } from '../../../../_list/navigation';
import { useCleanAddress, usePaging } from '../../../../_list/paging';
import { PastEnd } from '../../../../_list/PastEnd';
import { ProblemCard } from '../../../../_list/ProblemCard';
import { searchable, type SearchState } from '../../../../_list/search-state';
import { SearchPager } from '../../../../_list/SearchPager';
import { ListStack, Results } from '../../../../_list/styles';
import { ActionLink, Card, VisuallyHidden } from '../../../../_ui/parts';
import { ListCard } from '../../../people/_list/row-styles';
import { countText, LIST as C } from '../_copy';
import { COURSE_FILES_PATH, FILES_TRAIL, filesHref } from '../_paths';
import { FileRows, type FileRowsProps } from './FileRows';
import * as S from './styles';

export type FilesView = PageLoad<SearchState, CourseBackup>;

function Empty({ q, after }: SearchState): JSX.Element {
  if (after !== null) {
    return <PastEnd icon={<FileIcon />} href={filesHref({ q, after: null })} />;
  }
  return q === null ? (
    <EmptyState icon={<FileIcon />} title={C.emptyTitle} body={C.emptyBody} />
  ) : (
    <EmptyState
      icon={<SearchIcon />}
      title={C.noMatchTitle}
      body={C.noMatchBody}
      action={<ActionLink href={COURSE_FILES_PATH}>{C.clear}</ActionLink>}
    />
  );
}

interface ShownProps extends Omit<FileRowsProps, 'files'> {
  view: FilesView;
}

/** What stands where the list goes: the files, that there are none, or why they are missing. */
function Shown({ view, ...rows }: ShownProps): JSX.Element {
  if (view.kind === 'problem') {
    return (
      <div role="alert">
        <ProblemCard problem={view.problem} rows={C.rows} clearHref={COURSE_FILES_PATH} />
      </div>
    );
  }
  return view.rows.length > 0 ? (
    <ListCard>
      <FileRows files={view.rows} {...rows} />
    </ListCard>
  ) : (
    <Card>
      <Empty {...view.state} />
    </Card>
  );
}

function AddressNotice({ view, refused }: { view: FilesView; refused: boolean }) {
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

export interface FileListProps extends Pick<FileRowsProps, 'onRestore' | 'onDelete'> {
  view: FilesView;
  /** The address asked for a search the API would refuse. */
  refusedSearch: boolean;
}

/** The files with their search and pages. */
export function FileList({ view, refusedSearch, ...asks }: FileListProps): JSX.Element {
  const { state } = view;
  const rows = view.kind === 'rows' ? view : null;
  const { pending, go } = useListNavigation(state, filesHref);
  const paging = usePaging(view, go, pending);
  useCleanAddress(rows !== null && (rows.recovered || refusedSearch), filesHref(state));
  return (
    <ListStack>
      {searchable(view) ? <Search q={state.q} change={paging.change} /> : null}
      <AddressNotice view={view} refused={refusedSearch} />
      <Results ref={paging.results} tabIndex={-1} role="region" aria-label={C.region}>
        <Shown {...{ view, pending }} {...asks} />
      </Results>
      {rows?.rows.length ? (
        <SearchPager
          label={C.pages}
          countText={countText(rows.rows.length)}
          trail={FILES_TRAIL}
          hrefOf={filesHref}
          next={rows.next}
          {...{ state, pending, paging }}
        />
      ) : null}
      <VisuallyHidden role="status">{pending ? C.loading : null}</VisuallyHidden>
    </ListStack>
  );
}
