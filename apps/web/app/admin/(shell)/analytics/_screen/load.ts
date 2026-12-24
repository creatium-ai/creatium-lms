import 'server-only';
import type { LearningSummary, ReportCourse, UnitProgress } from '@open-lms/contracts';
import type { ApiResult } from '../../../../_api/admin-call';
import { fetchReportCourses } from '../../../../_api/courses';
import { fetchLearningSummary, fetchUnitProgress } from '../../../../_api/progress';
import { loadPage, type PageLoad } from '../../../_list/load-page';
import { problemOf, type ListProblem } from '../../../_list/problem';
import {
  coursesApiQuery,
  OVERVIEW,
  PAGE_SIZE,
  PREVIEW_SIZE,
  summaryApiQuery,
  teamsApiQuery,
  type AnalyticsState,
  type ShownList,
} from './address';

export interface TeamPick {
  id: string;
  name: string;
}

type Problem = { kind: 'problem'; problem: ListProblem };

export type FiguresView = { kind: 'figures'; summary: LearningSummary } | Problem;
export type TeamsView = PageLoad<AnalyticsState, UnitProgress>;
export type CoursesView = PageLoad<AnalyticsState, ReportCourse>;

export interface AnalyticsView {
  state: AnalyticsState;
  figures: FiguresView;
  /** The teams at the top of what this person sees, or in the one chosen: a few, or one page. */
  teams: TeamsView;
  /** A few, or one page. Null while all teams are shown, and for a manager of some teams: the API lists courses only across the organisation. */
  courses: CoursesView | null;
  /** The address named a team this person cannot see, or that is gone, so everyone is shown. */
  teamGone: boolean;
}

const problem = (answer: Extract<ApiResult<unknown>, { ok: false }>): Problem => ({
  kind: 'problem',
  problem: problemOf(answer),
});

/** What is asked of one of the two lists: its page when it was opened, else the first few. */
const askedOf = (state: AnalyticsState, list: ShownList) =>
  state.show === list
    ? { state, limit: PAGE_SIZE }
    : { state: { ...state, q: null, after: null }, limit: PREVIEW_SIZE };

function loadTeams(asked: AnalyticsState): Promise<TeamsView> {
  const { state, limit } = askedOf(asked, 'teams');
  return loadPage(state, ({ team, q, after }) =>
    fetchUnitProgress(teamsApiQuery(team, { q, after, limit })),
  );
}

function loadCourses(asked: AnalyticsState): Promise<CoursesView> {
  const { state, limit } = askedOf(asked, 'courses');
  return loadPage(state, (page) => fetchReportCourses(coursesApiQuery(page, limit)));
}

/** Someone who may not read every course has the overview in place of the list of courses. */
const allowed = (asked: AnalyticsState, readsEveryCourse: boolean): AnalyticsState =>
  asked.show === 'courses' && !readsEveryCourse ? { ...asked, ...OVERVIEW } : asked;

const figuresOf = (answer: Awaited<ReturnType<typeof fetchLearningSummary>>): FiguresView =>
  answer.ok ? { kind: 'figures', summary: answer.data } : problem(answer);

/** Everything the page counts, and the courses for someone who may read them. */
export async function loadAnalytics(
  asked: AnalyticsState,
  readsEveryCourse: boolean,
): Promise<AnalyticsView> {
  const state = allowed(asked, readsEveryCourse);
  const [answer, teams, courses] = await Promise.all([
    fetchLearningSummary(summaryApiQuery(state)),
    loadTeams(state),
    readsEveryCourse && state.show !== 'teams' ? loadCourses(state) : null,
  ]);
  if (!answer.ok && answer.kind === 'not_found' && state.team !== null) {
    const everyone = await loadAnalytics({ ...state, team: null, after: null }, readsEveryCourse);
    return { ...everyone, teamGone: true };
  }
  const listed = state.show === 'teams' ? teams : courses;
  return {
    state: listed?.state ?? state,
    figures: figuresOf(answer),
    teams,
    courses,
    teamGone: false,
  };
}
