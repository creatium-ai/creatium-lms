'use client';

import { Breadcrumbs, PageHeader } from '@open-lms/maker-ui';
import { useMemo, type JSX, type ReactNode } from 'react';
import type { PageLoad } from '../../../_list/load-page';
import type { ListNavigation } from '../../../_list/navigation';
import { PageStack, ShellLink } from '../../../_ui/parts';
import { reportPath } from '../../courses/_list/areas';
import { analyticsHref, OVERVIEW, type AnalyticsState } from './address';
import { TeamFilter, toTeam } from './Controls';
import { COURSES, COURSES_OF_TEAMS, TEAMS, TITLE } from './copy';
import type { AnalyticsView, TeamPick } from './load';
import { barOf, teamBarOf, type ProgressBar } from './numbers';
import { teamHref } from './Previews';
import { WholeList } from './WholeList';

type Whole = PageLoad<AnalyticsState, ProgressBar>;

function asBars<T>(view: PageLoad<AnalyticsState, T>, barFor: (row: T) => ProgressBar): Whole {
  return view.kind === 'problem' ? view : { ...view, rows: view.rows.map(barFor) };
}

export interface WholeListScreenProps {
  view: AnalyticsView;
  /** False for a manager of some teams, whose list has only the courses of their people. */
  everyone: boolean;
  /** The team chosen, and whether there is one to choose. */
  team: TeamPick | null;
  hasTeams: boolean;
  intro: ReactNode;
  /** What could not be done as the address asked. */
  notices: ReactNode;
  refusedSearch: boolean;
  nav: ListNavigation<AnalyticsState>;
}

/** One of the overview's two lists with a page to itself. */
export function WholeListScreen(props: WholeListScreenProps): JSX.Element {
  const { view, everyone, team, hasTeams, intro, notices, refusedSearch, nav } = props;
  const { state, teams, courses } = view;
  const isCourses = state.show === 'courses' && courses !== null;
  // The same rows stay the same view: another one tells the list that its next page is here.
  const shown = useMemo(
    () => (isCourses ? asBars(courses, barOf) : asBars(teams, teamBarOf)),
    [isCourses, courses, teams],
  );
  const courseWords = everyone ? COURSES : COURSES_OF_TEAMS;
  const words = isCourses ? courseWords : TEAMS;
  const back = { label: TITLE, href: analyticsHref({ ...state, ...OVERVIEW }) };
  return (
    <PageStack>
      <PageHeader
        breadcrumbs={
          <Breadcrumbs items={[back, { label: words.title }]} linkComponent={ShellLink} />
        }
        title={words.title}
        description={intro}
        actions={hasTeams ? <TeamFilter team={team} onTeam={toTeam(nav.go)} /> : undefined}
      />
      {notices}
      <WholeList
        view={shown}
        words={words}
        refusedSearch={refusedSearch}
        nav={nav}
        hrefOf={isCourses ? reportPath : ({ id }) => teamHref(state, id)}
      />
    </PageStack>
  );
}
