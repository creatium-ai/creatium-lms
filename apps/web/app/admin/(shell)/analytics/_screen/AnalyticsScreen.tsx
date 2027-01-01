'use client';

import { Notice, PageHeader } from '@open-lms/maker-ui';
import type { JSX, ReactNode } from 'react';
import { useListNavigation } from '../../../_list/navigation';
import { useCleanAddress } from '../../../_list/paging';
import { ActionLink, Fact, PageStack } from '../../../_ui/parts';
import { atRiskHref } from '../_at-risk/address';
import { AT_RISK_COPY } from '../_at-risk/copy';
import { analyticsHref } from './address';
import { Controls } from './Controls';
import * as C from './copy';
import { FiguresRow } from './FiguresRow';
import type { AnalyticsView, FiguresView, TeamPick } from './load';
import { Previews } from './Previews';
import * as S from './styles';
import { WholeListScreen } from './WholeListScreen';

/** The team chosen. Its name comes with the figures, so without them it has a plain one. */
function teamOf({ state, figures }: AnalyticsView): TeamPick | null {
  if (figures.kind === 'figures') {
    return figures.summary.unit;
  }
  return state.team === null ? null : { id: state.team, name: C.CHOSEN_TEAM };
}

function introOf(view: FiguresView): ReactNode {
  if (view.kind === 'problem') {
    return undefined;
  }
  const { unit, covers } = view.summary;
  if (unit !== null) {
    return C.forTeam(unit.name);
  }
  // Whose numbers these are is a fact, so a phone says it too: its filter reads "All teams".
  return covers.units === 'all' ? C.FOR_EVERYONE : <Fact>{C.FOR_TEAMS}</Fact>;
}

// One reason is enough when nothing could be read.
const nothingRead = ({ figures, teams, courses }: AnalyticsView): boolean =>
  [figures, teams, courses].every((part) => part === null || part.kind === 'problem');

const hasTeams = ({ state, teams }: AnalyticsView): boolean =>
  state.team !== null ||
  state.show === 'teams' ||
  teams.kind === 'problem' ||
  teams.rows.length > 0;

interface NoticesProps {
  view: AnalyticsView;
  exportFailed: boolean;
}

function Notices({ view, exportFailed }: NoticesProps): JSX.Element | null {
  useCleanAddress(view.teamGone || exportFailed, analyticsHref(view.state));
  if (!view.teamGone && !exportFailed) {
    return null;
  }
  return (
    <Notice tone="warning" role="status">
      {exportFailed ? C.NOTICES.exportFailed : C.NOTICES.teamGone}
    </Notice>
  );
}

/** The title, with the way to who may not finish in time. */
const Heading = ({ intro, team }: { intro: ReactNode; team: string | null }): JSX.Element => (
  <PageHeader
    title={C.TITLE}
    description={intro}
    actions={<ActionLink href={atRiskHref({ team, after: null })}>{AT_RISK_COPY.title}</ActionLink>}
  />
);

export interface AnalyticsScreenProps {
  view: AnalyticsView;
  /** Whose learning this is: everyone's, or that of the teams this person manages. */
  everyone: boolean;
  refusedSearch?: boolean;
  /** The file asked for could not be made, so the browser was sent back here. */
  exportFailed?: boolean;
}

/** The analytics page: learning over a period, then how far each team and each course is. */
export function AnalyticsScreen({
  view,
  everyone,
  refusedSearch = false,
  exportFailed = false,
}: AnalyticsScreenProps): JSX.Element {
  const { state, figures } = view;
  const nav = useListNavigation(state, analyticsHref);
  const nothing = nothingRead(view);
  const chosen = { team: teamOf(view), hasTeams: hasTeams(view) };
  const intro = introOf(figures);
  const notices = <Notices view={view} exportFailed={exportFailed} />;
  if (state.show !== null) {
    return (
      <WholeListScreen {...{ view, everyone, intro, notices, refusedSearch, nav }} {...chosen} />
    );
  }
  return (
    <PageStack>
      <Heading intro={intro} team={state.team} />
      {nothing ? null : (
        <Controls {...{ state, everyone }} team={chosen.team} teams={chosen.hasTeams} go={nav.go} />
      )}
      {notices}
      <S.Page>
        <FiguresRow view={figures} days={state.days} busy={nav.pending} />
        {nothing ? null : <Previews view={view} busy={nav.pending} />}
      </S.Page>
    </PageStack>
  );
}
