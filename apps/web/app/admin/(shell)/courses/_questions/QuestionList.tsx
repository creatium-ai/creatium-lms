'use client';

import { BookIcon, EmptyState, Notice, SearchIcon } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { useListNavigation, usePreviousPage } from '../../../_list/navigation';
import { Pager } from '../../../_list/Pager';
import { useCleanAddress, usePaging, type Paging } from '../../../_list/paging';
import { ProblemCard } from '../../../_list/ProblemCard';
import { Results } from '../../../_list/styles';
import { ActionLink, Card, VisuallyHidden } from '../../../_ui/parts';
import { ListStack } from '../_list/styles';
import { countText, QUESTIONS_COPY as C } from './copy';
import type { QuestionsView } from './load';
import {
  isFiltered,
  QUESTIONS_LIST_ID,
  QUESTIONS_PATH,
  QUESTIONS_TRAIL,
  questionsHref,
  type QuestionState,
} from './question-state';
import { QuestionRows, type AskQuestion } from './QuestionRows';
import { QuestionToolbar } from './QuestionToolbar';

/** Nothing to show, and the one way on from there. */
function Empty({ state }: { state: QuestionState }): JSX.Element {
  const { after, archived } = state;
  if (after !== null) {
    const start = questionsHref({ ...state, after: null });
    return (
      <EmptyState
        icon={<BookIcon />}
        title={C.noMatchTitle}
        action={<ActionLink href={start}>{C.firstPage}</ActionLink>}
      />
    );
  }
  if (isFiltered(state)) {
    return (
      <EmptyState
        icon={<SearchIcon />}
        title={C.noMatchTitle}
        body={C.noMatchBody}
        action={<ActionLink href={QUESTIONS_PATH}>{C.clear}</ActionLink>}
      />
    );
  }
  return archived ? (
    <EmptyState
      icon={<BookIcon />}
      title={C.noneArchivedTitle}
      body={C.noneArchivedBody}
      action={<ActionLink href={QUESTIONS_PATH}>{C.back}</ActionLink>}
    />
  ) : (
    <EmptyState icon={<BookIcon />} title={C.emptyTitle} body={C.emptyBody} />
  );
}

interface ShownProps {
  view: QuestionsView;
  busy: boolean;
  onAsk: AskQuestion;
}

function Shown({ view, busy, onAsk }: ShownProps): JSX.Element {
  if (view.kind === 'problem') {
    return (
      <div role="alert">
        <ProblemCard problem={view.problem} rows={C.rows} clearHref={QUESTIONS_PATH} />
      </div>
    );
  }
  return view.rows.length > 0 ? (
    <QuestionRows questions={view.rows} busy={busy} onAsk={onAsk} />
  ) : (
    <Card>
      <Empty state={view.state} />
    </Card>
  );
}

interface PagesProps {
  view: Extract<QuestionsView, { kind: 'rows' }>;
  pending: boolean;
  paging: Paging<QuestionState>;
}

function Pages({ view, pending, paging }: PagesProps): JSX.Element {
  const { state, next, rows, total = rows.length } = view;
  const { after } = state;
  const filters = questionsHref({ ...state, after: null });
  const previous = usePreviousPage({ key: QUESTIONS_TRAIL, filters, after, next });
  return (
    <Pager
      label={C.pages}
      countText={countText(total)}
      onFirstPage={after === null}
      previous={previous}
      next={next}
      pending={pending}
      paging={paging.paging}
      onPage={paging.page}
    />
  );
}

interface ElsewhereProps {
  recovered: boolean;
  refused: boolean;
}

export interface QuestionListProps {
  view: QuestionsView;
  /** The address asked for a search the API would refuse. */
  refusedSearch: boolean;
  /** A change is being saved. */
  saving: boolean;
  onAsk: AskQuestion;
}

/** Why the list is not at the place, or for the search, that the address asked for. */
function Elsewhere({ recovered, refused }: ElsewhereProps): JSX.Element | null {
  return recovered || refused ? (
    <Notice tone="warning" role="status">
      {recovered ? C.recovered : C.refusedSearch}
    </Notice>
  ) : null;
}

/** Search and category, then the questions, page by page. */
export function QuestionList(props: QuestionListProps): JSX.Element {
  const { view, refusedSearch, saving, onAsk } = props;
  const rows = view.kind === 'rows' ? view : null;
  const { pending, go } = useListNavigation(view.state, questionsHref);
  const paging = usePaging(view, go, pending);
  const recovered = rows?.recovered === true;
  useCleanAddress(rows !== null && (recovered || refusedSearch), questionsHref(view.state));
  return (
    <ListStack>
      <QuestionToolbar view={view} go={paging.change} />
      <Elsewhere recovered={recovered} refused={refusedSearch} />
      <Results
        ref={paging.results}
        id={QUESTIONS_LIST_ID}
        tabIndex={-1}
        role="region"
        aria-label={C.region}
      >
        <Shown view={view} busy={pending || saving} onAsk={onAsk} />
      </Results>
      {rows?.rows.length ? <Pages view={rows} pending={pending} paging={paging} /> : null}
      <VisuallyHidden role="status">
        {pending ? C.loading : rows && `${countText(rows.rows.length)} shown.`}
      </VisuallyHidden>
    </ListStack>
  );
}
