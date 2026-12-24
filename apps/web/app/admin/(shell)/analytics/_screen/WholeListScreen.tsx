'use client';

import { Breadcrumbs, PageHeader } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import type { PageLoad } from '../../../_list/load-page';
import type { ListNavigation } from '../../../_list/navigation';
import { PageStack, ShellLink } from '../../../_ui/parts';
import { reportPath } from '../../courses/_list/areas';
import { analyticsHref, OVERVIEW, type AnalyticsState } from './address';
import { TeamFilter } from './Controls';
import { COURSES, TEAMS, TITLE } from './copy';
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
  /** The team chosen, and whether there is one to choose. */
  team: TeamPick | null;
  hasTeams: boolean;
  intro: string | undefined;
  refusedSearch: boolean;
  nav: ListNavigation<AnalyticsState>;
}

/** One of the overview's two lists with a page to itself. */
export function WholeListScreen(props: WholeListScreenProps): JSX.Element {
  const { view, team, hasTeams, intro, refusedSearch, nav } = props;
  const { state, teams, courses } = view;
  const isCourses = state.show === 'courses' && courses !== null;
  const words = isCourses ? COURSES : TEAMS;
  const back = { label: TITLE, href: analyticsHref({ ...state, ...OVERVIEW }) };
  return (
    <PageStack>
      <PageHeader
        breadcrumbs={
          <Breadcrumbs items={[back, { label: words.title }]} linkComponent={ShellLink} />
        }
        title={words.title}
        description={intro}
        actions={hasTeams ? <TeamFilter team={team} go={nav.go} /> : undefined}
      />
      <WholeList
        view={isCourses ? asBars(courses, barOf) : asBars(teams, teamBarOf)}
        words={words}
        refusedSearch={refusedSearch}
        nav={nav}
        hrefOf={isCourses ? reportPath : ({ id }) => teamHref(state, id)}
      />
    </PageStack>
  );
}
