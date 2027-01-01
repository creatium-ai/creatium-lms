'use client';

import { Breadcrumbs, EmptyState, Notice, PageHeader, UsersIcon } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { useListNavigation, usePreviousPage } from '../../../_list/navigation';
import { Pager } from '../../../_list/Pager';
import { useCleanAddress, usePaging, type Paging } from '../../../_list/paging';
import { PastEnd } from '../../../_list/PastEnd';
import { ProblemCard } from '../../../_list/ProblemCard';
import * as S from '../../../_list/styles';
import { Card, Fact, PageStack, ShellLink, VisuallyHidden } from '../../../_ui/parts';
import { ANALYTICS_PATH } from '../_screen/address';
import { TeamFilter } from '../_screen/Controls';
import { TITLE } from '../_screen/copy';
import { atRiskHref, type AtRiskState } from './address';
import { AtRiskTable } from './AtRiskTable';
import { AT_RISK_COPY as C, rowsText } from './copy';
import type { AtRiskView } from './load';

export interface AtRiskScreenProps {
  view: AtRiskView;
  /** False for a manager of some teams, whom the API gives only their own people. */
  everyone: boolean;
}

type Rows = Extract<AtRiskView['list'], { kind: 'rows' }>;

const Nobody = ({ state }: { state: AtRiskState }): JSX.Element => (
  <Card>
    {state.after === null ? (
      <EmptyState icon={<UsersIcon />} title={C.nobody} body={C.nobodyBody} />
    ) : (
      <PastEnd icon={<UsersIcon />} href={atRiskHref({ ...state, after: null })} />
    )}
  </Card>
);

interface PagesProps {
  list: Rows;
  pending: boolean;
  paging: Paging<AtRiskState>;
}

function Pages({ list, pending, paging }: PagesProps): JSX.Element {
  const { state, next, rows } = list;
  const { after } = state;
  const filters = atRiskHref({ ...state, after: null });
  const previous = usePreviousPage({ key: 'lms_at_risk_trail', filters, after, next });
  return (
    <Pager
      label={C.pages}
      countText={`${rowsText(rows.length)} on this page`}
      onFirstPage={after === null}
      previous={previous}
      next={next}
      pending={pending}
      paging={paging.paging}
      onPage={paging.page}
    />
  );
}

function Listed({ list, pending, paging }: PagesProps): JSX.Element {
  const { rows, state } = list;
  return (
    <>
      <S.Results ref={paging.results} tabIndex={-1} role="region" aria-label={C.title}>
        {rows.length > 0 ? <AtRiskTable rows={rows} busy={pending} /> : <Nobody state={state} />}
      </S.Results>
      {rows.length > 0 ? <Pages {...{ list, pending, paging }} /> : null}
      <S.Hint>{C.rules}</S.Hint>
      <S.Hint>{C.unseen}</S.Hint>
      <VisuallyHidden role="status">
        {pending ? C.loading : `${rowsText(rows.length)} shown.`}
      </VisuallyHidden>
    </>
  );
}

function noticeOf({ teamGone, list }: AtRiskView): string | null {
  if (teamGone) {
    return C.teamGone;
  }
  return list.kind === 'rows' && list.recovered ? C.recovered : null;
}

/** Who may not finish a course in time, each with the reason, and the rules under the list. */
export function AtRiskScreen({ view, everyone }: AtRiskScreenProps): JSX.Element {
  const { list, team } = view;
  const { pending, go } = useListNavigation(list.state, atRiskHref);
  const paging = usePaging(list, go, pending);
  const notice = noticeOf(view);
  useCleanAddress(notice !== null, atRiskHref(list.state));
  const trail = [{ label: TITLE, href: ANALYTICS_PATH }, { label: C.title }];
  return (
    <PageStack>
      <PageHeader
        title={C.title}
        description={everyone ? C.intro : <Fact>{C.teams}</Fact>}
        breadcrumbs={<Breadcrumbs items={trail} linkComponent={ShellLink} />}
        actions={
          <TeamFilter
            team={team}
            onTeam={(chosen) => paging.change(() => ({ team: chosen, after: null }), 'push')}
          />
        }
      />
      {notice === null ? null : (
        <Notice tone="warning" role="status">
          {notice}
        </Notice>
      )}
      <S.ListStack>
        {list.kind === 'rows' ? (
          <Listed {...{ list, pending, paging }} />
        ) : (
          <div role="alert">
            <ProblemCard
              problem={list.problem}
              rows={C.rows}
              clearHref={atRiskHref({ team: null, after: null })}
            />
          </div>
        )}
      </S.ListStack>
    </PageStack>
  );
}
