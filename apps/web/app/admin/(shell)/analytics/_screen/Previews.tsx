'use client';

import type { JSX } from 'react';
import { withAmong } from '../../courses/_learners/learner-filter';
import { reportPath } from '../../courses/_list/areas';
import { analyticsHref, listOf, OVERVIEW, type AnalyticsState } from './address';
import { COURSES, TEAMS } from './copy';
import type { AnalyticsView, CoursesView, TeamsView } from './load';
import { barOf, teamBarOf, type ProgressBar } from './numbers';
import { PartProblem, PreviewCard } from './PreviewCard';
import * as S from './styles';

interface PartProps<View> {
  view: View;
  state: AnalyticsState;
  busy: boolean;
}

/** The page of one team, from the overview or from the whole list. */
export const teamHref = (state: AnalyticsState, id: string): string =>
  analyticsHref({ ...state, ...OVERVIEW, team: id });

/** The learner report and its CSV should cover the same team as the course bar. */
export const courseHrefFor =
  ({ team }: AnalyticsState) =>
  (course: ProgressBar): string =>
    withAmong(reportPath(course), team === null ? null : { kind: 'team', id: team });

/** How far each team is; opening one shows the whole page for that team. Nothing without teams. */
function Teams({ view, state, busy }: PartProps<TeamsView>): JSX.Element | null {
  if (view.kind === 'problem') {
    return <PartProblem problem={view.problem} words={TEAMS} clearHref={analyticsHref(state)} />;
  }
  return view.rows.length === 0 ? null : (
    <PreviewCard
      words={TEAMS}
      bars={view.rows.map(teamBarOf)}
      hrefOf={({ id }) => teamHref(state, id)}
      allHref={view.next === null ? null : analyticsHref(listOf(state, 'teams'))}
      busy={busy}
    />
  );
}

/** How many finish each course, with the way to its learners. */
function Courses({ view, state, busy }: PartProps<CoursesView>): JSX.Element {
  if (view.kind === 'problem') {
    return <PartProblem problem={view.problem} words={COURSES} clearHref={analyticsHref(state)} />;
  }
  return (
    <PreviewCard
      words={COURSES}
      bars={view.rows.map(barOf)}
      hrefOf={courseHrefFor(state)}
      allHref={view.next === null ? null : analyticsHref(listOf(state, 'courses'))}
      busy={busy}
    />
  );
}

/** The first teams beside the first courses. */
export function Previews({ view, busy }: { view: AnalyticsView; busy: boolean }): JSX.Element {
  const { state, teams, courses } = view;
  return (
    <S.Parts>
      <Teams view={teams} state={state} busy={busy} />
      {courses === null ? null : <Courses view={courses} state={state} busy={busy} />}
    </S.Parts>
  );
}
