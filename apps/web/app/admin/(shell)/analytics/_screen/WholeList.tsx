'use client';

import { MAX_SEARCH_LENGTH } from '@open-lms/contracts';
import { EmptyState, Notice } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { ListSearch } from '../../../_list/ListSearch';
import type { PageLoad } from '../../../_list/load-page';
import { usePreviousPage, type ListNavigation } from '../../../_list/navigation';
import { Pager } from '../../../_list/Pager';
import { useCleanAddress, usePaging } from '../../../_list/paging';
import { Results, SearchOnly } from '../../../_list/styles';
import { ActionLink, VisuallyHidden } from '../../../_ui/parts';
import { analyticsHref, USUAL_PERIOD, type AnalyticsState } from './address';
import { LOW_NOTE, type ListWords } from './copy';
import type { ProgressBar } from './numbers';
import { PartProblem } from './PreviewCard';
import { ProgressBars } from './ProgressBars';
import * as S from './styles';

type View = PageLoad<AnalyticsState, ProgressBar>;
type Rows = Extract<View, { kind: 'rows' }>;

export interface WholeListProps {
  view: View;
  words: ListWords;
  refusedSearch: boolean;
  nav: ListNavigation<AnalyticsState>;
  hrefOf: (bar: ProgressBar) => string;
}

function Nothing({ state, words }: { state: AnalyticsState; words: ListWords }): JSX.Element {
  const past = state.after !== null;
  const searched = state.q === null ? words.empty.none : words.empty.noMatch;
  const { title, body, action } = past ? words.empty.past : searched;
  const href = analyticsHref({ ...state, after: null, q: past ? state.q : null });
  return (
    <EmptyState
      title={title}
      body={body}
      action={action === null ? undefined : <ActionLink href={href}>{action}</ActionLink>}
    />
  );
}

interface PagesProps {
  view: Rows;
  words: ListWords;
  pending: boolean;
  paging: ReturnType<typeof usePaging<AnalyticsState>>;
}

function Pages({ view, words, pending, paging }: PagesProps): JSX.Element {
  const { state, next, rows } = view;
  const { after } = state;
  // The period does not change what is listed, so it is no part of the trail.
  const filters = analyticsHref({ ...state, days: USUAL_PERIOD, after: null });
  const key = `lms_analytics_${state.show ?? 'list'}`;
  const previous = usePreviousPage({ key, filters, after, next });
  return (
    <Pager
      label={words.pages}
      countText={words.onPage(rows.length)}
      onFirstPage={after === null}
      previous={previous}
      next={next}
      pending={pending}
      paging={paging.paging}
      onPage={paging.page}
    />
  );
}

function Told({ notice }: { notice: string | null }): JSX.Element | null {
  return notice === null ? null : (
    <Notice tone="warning" role="status">
      {notice}
    </Notice>
  );
}

function Listed(props: WholeListProps & { view: Rows }): JSX.Element {
  const { view, words, refusedSearch, nav, hrefOf } = props;
  const { state, rows, recovered } = view;
  const { pending } = nav;
  const paging = usePaging(view, nav.go, pending);
  useCleanAddress(recovered || refusedSearch, analyticsHref(state));
  const refused = refusedSearch ? words.refusedSearch : null;
  return (
    <>
      <SearchOnly role="search">
        <ListSearch
          query={state.q}
          onQuery={(q) => paging.change((asked) => ({ ...asked, q, after: null }), 'replace')}
          label={words.search}
          placeholder={words.searchHint}
          maxLength={MAX_SEARCH_LENGTH}
          spokenHint
        />
      </SearchOnly>
      <Told notice={recovered ? words.recovered : refused} />
      <S.BarsCard>
        <Results ref={paging.results} tabIndex={-1} role="region" aria-label={words.title}>
          {rows.length > 0 ? (
            <ProgressBars label={words.list} bars={rows} hrefOf={hrefOf} busy={pending} />
          ) : (
            <Nothing state={state} words={words} />
          )}
        </Results>
        {rows.some(({ low }) => low) ? <S.Small>{LOW_NOTE}</S.Small> : null}
      </S.BarsCard>
      {rows.length > 0 ? <Pages {...{ view, words, pending, paging }} /> : null}
      <VisuallyHidden role="status">
        {pending ? words.loading : words.shown(rows.length)}
      </VisuallyHidden>
    </>
  );
}

/** Every team or every course, with a search and pages, or why they could not be read. */
export function WholeList(props: WholeListProps): JSX.Element {
  const { view, words } = props;
  if (view.kind === 'problem') {
    const clearHref = analyticsHref({ ...view.state, q: null, after: null });
    return <PartProblem problem={view.problem} words={words} clearHref={clearHref} />;
  }
  return <Listed {...props} view={view} />;
}
