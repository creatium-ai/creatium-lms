'use client';

import { Button, EmptyState, Notice, SearchIcon } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { firstPage, placeOf } from '../../../../_list/page-numbers';
import { Pager } from '../../../../_list/Pager';
import { useCleanAddress } from '../../../../_list/paging';
import { ListStack } from '../../../../_list/styles';
import { ActionLink, Card, VisuallyHidden } from '../../../../_ui/parts';
import { SettingsPageTop, SettingsStack } from '../../../../_ui/settings';
import * as C from '../_copy/screen';
import { auditHref, clearHref, hasFilters, type AuditState } from '../_state/address';
import { isWithinWeek, lastWeek } from '../_state/dates';
import type { AuditView } from '../_state/load';
import { Filters } from './Filters';
import { Problem } from './Problem';
import { RecordList } from './RecordList';
import * as S from './styles';
import { useAuditNavigation, type AuditNavigation } from './useAuditNavigation';
import { useCsvExport } from './useCsvExport';

type RecordsView = Extract<AuditView, { kind: 'records' }>;

interface NothingProps {
  state: AuditState;
  /** A link here goes away with its answer. */
  onLeave: () => void;
}

function Nothing({ state, onLeave }: NothingProps): JSX.Element {
  if (state.after !== null) {
    const first = auditHref(firstPage(state));
    return (
      <EmptyState
        {...C.EMPTY.past}
        action={
          <ActionLink href={first} onClick={onLeave}>
            {C.FIRST_PAGE}
          </ActionLink>
        }
      />
    );
  }
  return hasFilters(state) ? (
    <EmptyState
      icon={<SearchIcon />}
      {...C.EMPTY.filtered}
      action={
        <ActionLink href={clearHref(state)} onClick={onLeave}>
          {C.CLEAR}
        </ActionLink>
      }
    />
  ) : (
    <EmptyState {...C.EMPTY.none} />
  );
}

interface ShownProps {
  view: RecordsView;
  nav: AuditNavigation;
}

function Pages({ view, nav }: ShownProps): JSX.Element {
  const { rows, state, next, total } = view;
  const { pending, paging, previous, resize } = nav;
  const place = placeOf(state, { rows: rows.length, next, total });
  return (
    <Pager
      label={C.PAGES}
      countText={C.countText(rows.length)}
      onFirstPage={state.after === null}
      previous={previous}
      next={next}
      pending={pending}
      paging={paging.paging}
      onPage={paging.page}
      numbers={{ place, size: state.size, onSize: resize }}
    />
  );
}

function Shown({ view, nav }: ShownProps): JSX.Element {
  const { rows, recovered, state } = view;
  const { pending, paging } = nav;
  useCleanAddress(recovered, auditHref(state));
  return (
    <>
      {recovered ? (
        <Notice tone="warning" role="status">
          {C.RECOVERED}
        </Notice>
      ) : null}
      <S.Results ref={paging.results} tabIndex={-1} role="region" aria-label={C.CAPTION}>
        {rows.length > 0 ? (
          <RecordList rows={rows} busy={pending} />
        ) : (
          <Card>
            <Nothing state={state} onLeave={nav.focusNext} />
          </Card>
        )}
      </S.Results>
      {rows.length > 0 ? <Pages view={view} nav={nav} /> : null}
      <VisuallyHidden role="status">
        {pending ? C.LOADING : C.shownText(rows.length)}
      </VisuallyHidden>
    </>
  );
}

/** The top of the page, with the way to save what the filters leave. */
function Head({ view }: { view: AuditView }): JSX.Element {
  const { busy, problem, run } = useCsvExport(view.state);
  const nothing = view.kind === 'problem' || view.rows.length === 0;
  return (
    <>
      <SettingsPageTop
        entry={{ key: 'audit', label: C.TITLE }}
        fact={C.FACT}
        actions={
          <Button variant="secondary" onClick={run} loading={busy} disabled={nothing}>
            {C.EXPORT}
          </Button>
        }
      />
      {problem ? (
        <Notice tone="warning" role="alert">
          {C.EXPORT_PROBLEMS[problem]}
        </Notice>
      ) : null}
    </>
  );
}

/** The audit log: what to look for, then who changed what, newest first. */
export function AuditScreen({ view }: { view: AuditView }): JSX.Element {
  const nav = useAuditNavigation(view);
  const showLastWeek = (): void => {
    nav.focusNext();
    nav.filter(lastWeek());
  };
  return (
    <SettingsStack data-wide>
      <Head view={view} />
      <ListStack>
        <Filters
          state={view.state}
          names={view.names}
          onChange={nav.filter}
          onClear={nav.focusNext}
        />
        {view.kind === 'problem' ? (
          <Problem
            problem={view.problem}
            onLastWeek={showLastWeek}
            short={isWithinWeek(view.state)}
          />
        ) : (
          <Shown view={view} nav={nav} />
        )}
      </ListStack>
    </SettingsStack>
  );
}
