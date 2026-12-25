import type { OrgUnit, OrgUnitKind } from '@open-lms/contracts';
import type { Problem } from '../_data/answer';

export const INTRO = 'Your teams, and who is in each.';
export const TREE_LABEL = 'All teams';
export const SEARCH_LABEL = 'Search teams';
export const RESULTS_LABEL = 'Teams found';
/** The page's name, for the heading of one that shows no unit. */
export const TEAMS = 'Teams';
export const BACK = 'Back to teams';
export const CHOOSE = {
  title: 'Choose a team',
  body: 'Its people and managers show here.',
};
export const NO_UNITS = {
  title: 'No teams yet',
  manage: 'Add your first team, then put people in it.',
  read: 'They show here once an admin adds them.',
};
export const NOTHING_FOUND = 'No team you can see has this in its name.';
export const nothingFoundFor = (search: string): string => `Nothing found for "${search}"`;
export const CLEAR_SEARCH = 'Clear search';
export const GONE = {
  title: 'This team was not found',
  body: 'It may have been deleted, or it may be outside the part of the organization you can see.',
};

export const KIND_LABELS: Readonly<Record<OrgUnitKind, string>> = {
  division: 'Division',
  team: 'Team',
};

const counted = (count: number, one: string, many: string): string =>
  `${count.toLocaleString('en-GB')} ${count === 1 ? one : many}`;
export const unitCount = (count: number): string => counted(count, 'team', 'teams');
export const peopleNumber = (count: number): string => count.toLocaleString('en-GB');
export const peopleCount = (count: number): string => counted(count, 'person', 'people');

export const INSIDE = 'Teams inside';
/** Which teams are inside, short enough for one line. */
export const teamsLine = (first: string | undefined, count: number): string | undefined =>
  first === undefined || count === 1 ? first : `${first} and ${count - 1} more`;

/** Where a unit sits, as one line: the units above it, or the top. */
export const placeOf = (unit: OrgUnit): string =>
  unit.path.length === 0 ? 'At the top' : unit.path.map((step) => step.name).join(' / ');

/** What a screen reader hears around the name and the number a row shows: "Sales division, 3 people". */
export const rowWords = (unit: OrgUnit): { kind: string; people: string } => ({
  kind: ` ${KIND_LABELS[unit.kind].toLowerCase()}, `,
  people: unit.memberCount === 1 ? ' person' : ' people',
});

/** How many teams are right under it, after the people. */
export const insideCount = (unit: OrgUnit): string => `, ${unitCount(unit.childCount)}`;

/** How far a team is, on its card. */
export const PROGRESS_COPY = {
  done: '% done',
  inside: 'with the teams inside',
  none: 'No courses yet',
};

const SOURCE_LABELS: Readonly<Record<string, string>> = {
  scim: 'your identity provider',
  ldap: 'your directory (LDAP)',
};
export const sourceName = (source: string): string =>
  Object.hasOwn(SOURCE_LABELS, source) ? (SOURCE_LABELS[source] ?? source) : source;

export const ROW_COPY = {
  loading: 'Loading teams',
  failed: 'These teams could not be loaded. Try again',
  more: 'Show more teams',
};
export const loadedMore = (count: number): string => `${unitCount(count)} loaded`;

const PROBLEMS: Readonly<Record<Problem, { title: string; body: string }>> = {
  signed_out: {
    title: 'Your sign-in has changed',
    body: 'You were signed out, or your account changed, while this page was open. Try again to see where you stand.',
  },
  forbidden: {
    title: 'You can no longer see this',
    body: 'Your access changed while this page was open. Ask an administrator if you need it back.',
  },
  not_found: GONE,
  network: {
    title: 'We could not reach the server',
    body: 'Nothing is lost. Check your connection, then try again.',
  },
  auth: {
    title: 'The sign-in server is not answering',
    body: 'We could not check who you are just now. Nothing is lost. Wait a minute, then try again.',
  },
  error: {
    title: 'Something went wrong',
    body: 'Try again. If it keeps happening, tell support what you were doing and when.',
  },
};
export const problemCopy = (problem: Problem): { title: string; body: string } => PROBLEMS[problem];
