import { CourseListQuery, OVERVIEW_PERIODS, type LearnerStatus } from '@open-lms/contracts';
import { z } from 'zod';
import {
  parseSearchState,
  readParam,
  refusedSearch,
  type AddressParams,
  type SearchState,
} from '../../../_list/search-state';

export const ANALYTICS_PATH = '/admin/analytics';
export const TEAMS_PATH = `${ANALYTICS_PATH}/teams`;
export const EXPORT_PATH = `${ANALYTICS_PATH}/export`;
export const LOG_PATH = `${ANALYTICS_PATH}/log`;
const PEOPLE_FILE_PATH = `${ANALYTICS_PATH}/learners/export`;
/** How many teams and courses the overview shows, and how many a page of the whole list. */
export const PREVIEW_SIZE = 5;
export const PAGE_SIZE = 20;

export type PeriodDays = (typeof OVERVIEW_PERIODS)[number];
export const USUAL_PERIOD: PeriodDays = '30';

const Period = z.enum(OVERVIEW_PERIODS);
const TeamId = z.guid().toLowerCase();
const { search, cursor } = CourseListQuery.shape;

/** What everything on the page counts: the period, and one team or everyone the person may see. */
export interface Counted {
  days: PeriodDays;
  team: string | null;
}

const Shown = z.enum(['teams', 'courses']);
export type ShownList = z.infer<typeof Shown>;

/** What the page shows: what is counted, and the list opened with "See all". It lives in the address. */
export interface AnalyticsState extends SearchState, Counted {
  /** Null for the overview, which has the first few of both. */
  show: ShownList | null;
}

/** Laid over a state: the overview, which has no search and no pages. */
export const OVERVIEW = { show: null, q: null, after: null } as const;

/** The whole list from its first page, for the same team and period. */
export const listOf = (state: AnalyticsState, show: ShownList): AnalyticsState => ({
  ...state,
  ...OVERVIEW,
  show,
});

/** Changing the parent team starts its list again. A course title still means the same thing. */
export const withTeam = (state: AnalyticsState, team: string | null): AnalyticsState => ({
  ...state,
  team,
  q: state.show === 'teams' ? null : state.q,
  after: null,
});

/** The period a value names, or the usual one, so a mistyped address still shows the figures. */
export const periodOf = (raw: string | string[] | undefined): PeriodDays =>
  readParam(Period, raw) ?? USUAL_PERIOD;

export const countedOf = (params: AddressParams): Counted => ({
  days: periodOf(params.days),
  team: readParam(TeamId, params.team),
});

export function parseAnalyticsState(params: AddressParams): AnalyticsState {
  const asked = parseSearchState(params, { q: search, cursor });
  // A saved address from before the lists had pages of their own searched the courses.
  const searched = asked.q !== null || asked.after !== null ? 'courses' : null;
  return { ...asked, ...countedOf(params), show: readParam(Shown, params.show) ?? searched };
}

export const analyticsSearchRefused = (params: AddressParams): boolean =>
  refusedSearch(search, params);

const queryOf = (all: [string, string | null][]): string =>
  new URLSearchParams(
    all.filter((entry): entry is [string, string] => entry[1] !== null),
  ).toString();

export function analyticsHref({ days, team, show, q, after }: AnalyticsState): string {
  const query = queryOf([
    ['days', days === USUAL_PERIOD ? null : days],
    ['team', team],
    ['show', show],
    ['q', q],
    ['after', after],
  ]);
  return query === '' ? ANALYTICS_PATH : `${ANALYTICS_PATH}?${query}`;
}

/** The queries the API is asked with. It names a team by the id of its unit. */
export const summaryApiQuery = ({ days, team }: Counted): string =>
  queryOf([
    ['days', days],
    ['unit', team],
  ]);

export interface PageAsked {
  q?: string | null;
  after: string | null;
  limit: number;
}

export const teamsApiQuery = (team: string | null, { q = null, after, limit }: PageAsked): string =>
  queryOf([
    ['parentId', team],
    ['q', q],
    ['cursor', after],
    ['limit', String(limit)],
  ]);

export const coursesApiQuery = (
  { q, team, after }: Omit<AnalyticsState, 'days' | 'show'>,
  limit = PAGE_SIZE,
): string =>
  queryOf([
    ['search', q],
    ['unit', team],
    ['cursor', after],
    ['limit', String(limit)],
  ]);

/** The page with the same choices, saying that the file could not be made. */
export const exportFailedHref = ({ days, team }: Counted): string =>
  `${ANALYTICS_PATH}?${queryOf([
    ['days', days],
    ['team', team],
    ['export', 'failed'],
  ])}`;

/** The file of the people in every course. It is as of now, so no period is asked for. */
export const peopleFileHref = (status: LearnerStatus, team: string | null): string =>
  `${PEOPLE_FILE_PATH}?${queryOf([
    ['status', status],
    ['team', team],
  ])}`;
