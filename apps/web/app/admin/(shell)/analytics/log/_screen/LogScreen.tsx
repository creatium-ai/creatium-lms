'use client';

import {
  AlertIcon,
  Breadcrumbs,
  Button,
  EmptyState,
  Notice,
  PageHeader,
  SearchIcon,
} from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { useListNavigation } from '../../../../_list/navigation';
import { NumberedPager } from '../../../../_list/NumberedPager';
import { firstPage } from '../../../../_list/page-numbers';
import { useCleanAddress, usePaging, type Paging } from '../../../../_list/paging';
import { ProblemCard } from '../../../../_list/ProblemCard';
import { ListStack } from '../../../../_list/styles';
import { Card, PageStack, ShellLink, VisuallyHidden } from '../../../../_ui/parts';
import { LAST_WEEK, TOO_BROAD } from '../../../settings/audit-log/_copy/screen';
import { Results } from '../../../settings/audit-log/_screen/styles';
import { lastWeek } from '../../../settings/audit-log/_state/dates';
import { ANALYTICS_PATH, LOG_PATH } from '../../_screen/address';
import { hasFilters, logHref, type LogFilters, type LogState } from '../_state/address';
import type { LogView } from '../_state/load';
import * as C from './copy';
import { Filters } from './Filters';
import { LogList } from './LogList';

type RecordsView = Extract<LogView, { kind: 'records' }>;

function Nothing({ state }: { state: LogState }): JSX.Element {
  if (state.after !== null) {
    return <EmptyState {...C.EMPTY.past} />;
  }
  return hasFilters(state) ? (
    <EmptyState icon={<SearchIcon />} {...C.EMPTY.filtered} />
  ) : (
    <EmptyState {...C.EMPTY.none} />
  );
}

interface ShownProps {
  view: RecordsView;
  pending: boolean;
  paging: Paging<LogState>;
}

function Shown({ view, pending, paging }: ShownProps): JSX.Element {
  const { rows, state, next, recovered } = view;
  const count = rows.length;
  useCleanAddress(recovered, logHref(state));
  return (
    <>
      {recovered ? (
        <Notice tone="warning" role="status">
          {C.RECOVERED}
        </Notice>
      ) : null}
      <Results ref={paging.results} tabIndex={-1} role="region" aria-label={C.CAPTION}>
        {count > 0 ? (
          <LogList rows={rows} busy={pending} />
        ) : (
          <Card>
            <Nothing state={state} />
          </Card>
        )}
      </Results>
      {count > 0 || state.after !== null ? (
        <NumberedPager
          label={C.PAGES}
          countText={C.countText(count)}
          trail="lms_learning_log_trail"
          hrefOf={logHref}
          rows={count}
          {...{ state, next, pending, paging }}
        />
      ) : null}
      <VisuallyHidden role="status">{pending ? C.LOADING : C.shownText(count)}</VisuallyHidden>
    </>
  );
}

interface ProblemProps {
  problem: Extract<LogView, { kind: 'problem' }>['problem'];
  onLastWeek: () => void;
}

const Problem = ({ problem, onLastWeek }: ProblemProps): JSX.Element =>
  problem.kind === 'too_broad' ? (
    <Card>
      <EmptyState
        icon={<AlertIcon />}
        title={TOO_BROAD}
        body={C.TOO_BROAD_BODY}
        action={<Button onClick={onLastWeek}>{LAST_WEEK}</Button>}
      />
    </Card>
  ) : (
    <ProblemCard problem={problem} rows="learning steps" clearHref={LOG_PATH} />
  );

const TRAIL = [{ label: C.ANALYTICS, href: ANALYTICS_PATH }, { label: C.TITLE }];

/** The learning log: whom and what to look for, then who did what, newest first. */
export function LogScreen({ view }: { view: LogView }): JSX.Element {
  const { pending, go } = useListNavigation(view.state, logHref);
  const paging = usePaging(view, go, pending);
  const filter = (change: LogFilters): void =>
    paging.change((asked) => ({ ...firstPage(asked), ...change }), 'push');
  return (
    <PageStack>
      <PageHeader
        title={C.TITLE}
        description={C.INTRO}
        breadcrumbs={<Breadcrumbs items={TRAIL} linkComponent={ShellLink} />}
      />
      <ListStack>
        <Filters
          state={view.state}
          names={view.names}
          onChange={filter}
          onClear={() => paging.results.current?.focus()}
        />
        {view.kind === 'problem' ? (
          <Problem problem={view.problem} onLastWeek={() => filter(lastWeek())} />
        ) : (
          <Shown view={view} pending={pending} paging={paging} />
        )}
      </ListStack>
    </PageStack>
  );
}
