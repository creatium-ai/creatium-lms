import { LEARNERS_FILE_ROWS } from '@open-lms/contracts';
import type { FileProblem } from '../../../_ui/useFileExport';
import type { PeriodDays } from './address';
import { LOW_PERCENT, NOT_CURRENT } from './numbers';

export const TITLE = 'Analytics';
export const LOG_LINK = 'Learning log';
export const FOR_EVERYONE = 'How learning is going, across every team.';
export const FOR_TEAMS = 'How learning is going in the teams you manage.';

export const PERIOD = 'Period';
export const PERIODS: readonly { value: PeriodDays; label: string }[] = [
  { value: '7', label: '7 days' },
  { value: '30', label: '30 days' },
  { value: '90', label: '90 days' },
];

export const forTeam = (name: string): string => `How learning is going in ${name}.`;

export const TEAM = 'Team';
export const EVERY_TEAM = 'All teams';
export const CHOSEN_TEAM = 'Chosen team';
export const TEAM_SEARCH = 'Search teams';
export const TEAMS_FAILED = 'The teams could not be loaded. Try again.';
export const EXPORT = 'Export';
export const EXPORTING = 'Exporting';
export const totalsOf = (days: PeriodDays): string => `Totals, last ${days} days`;
/** Whom the file of people is of, when no team is chosen. */
export const EVERYONE = 'Everyone';
export const YOUR_TEAMS = 'Your teams';
// The period stands in the same row, and does not count here.
export const peopleOf = (whom: string): string => `${whom}, in every course, as of today`;
export const PEOPLE_PROBLEMS = {
  too_broad: `One file holds up to ${LEARNERS_FILE_ROWS.toLocaleString('en-US')} lines, one for each person and course. Choose one team, or only Overdue, then export again.`,
  refused: 'You can no longer export these people. Reload the page to see why.',
  gone: 'There is no file: that team is gone, or you cannot see it. Reload the page.',
  failed: 'The file could not be made just now. Try again.',
} as const satisfies Record<FileProblem, string>;

export const NOTICES = {
  teamGone: 'That team is gone, or you cannot see it, so every team you can see is shown.',
  exportFailed: 'The file could not be made. Nothing is lost. Try again in a minute.',
} as const;

export const FIGURES = 'Learning in numbers';
export const WHAT_COUNTS_TITLE = 'What is counted';
/** Why the two can differ: what happened in the period, beside what is there now. */
const WHAT_COUNTS = `Enrolled and Completed also count enrollments removed, people deactivated and courses unpublished since. More and fewer compare them with as many days before. Active learners include people deactivated since. Completion rate leaves out ${NOT_CURRENT}.`;
const TIME = new Intl.DateTimeFormat('en-US', {
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
  timeZone: 'UTC',
});

export const whatCounts = (lastDayEnd: string | undefined): string =>
  lastDayEnd ? `${WHAT_COUNTS} Days end at ${TIME.format(new Date(lastDayEnd))} UTC.` : WHAT_COUNTS;

/** Not the name of a color: the bars have the company's own. */
export const LOW_NOTE = `Lighter bars are under ${LOW_PERCENT}%`;

export const ACTIVITY = {
  title: 'Learning activity',
  day: 'Day',
  series: [
    { key: 'completed', label: 'Completed' },
    { key: 'enrolled', label: 'Enrolled', muted: true },
  ],
  none: 'No one enrolled or finished a course in these days.',
} as const;

export const SEE_ALL = 'See all';

interface Empty {
  title: string;
  body: string;
  action: string | null;
}

/** The words of one of the two lists, on the overview and on the page of its own. */
export interface ListWords {
  title: string;
  list: string;
  /** What the list holds, in the words for why it could not be loaded. */
  rows: string;
  pages: string;
  search: string;
  searchHint: string;
  loading: string;
  recovered: string;
  refusedSearch: string;
  onPage: (count: number) => string;
  shown: (count: number) => string;
  empty: Record<'none' | 'noMatch' | 'past', Empty>;
}

function wordsOf(one: string, many: string): Omit<ListWords, 'title' | 'list' | 'search'> {
  const counted = (count: number): string => (count === 1 ? `1 ${one}` : `${count} ${many}`);
  return {
    rows: many,
    pages: `Pages of ${many}`,
    searchHint: `Search ${many}`,
    loading: `Loading ${many}.`,
    recovered: 'That page link no longer works, so this is the first page.',
    refusedSearch: `That search could not be run, so every ${one} is shown. A search can be up to 100 characters.`,
    onPage: (count) => `${counted(count)} on this page`,
    shown: (count) => `${counted(count)} shown.`,
    empty: {
      none: {
        title: `No ${many} yet`,
        body: 'They show here once someone adds them.',
        action: null,
      },
      noMatch: {
        title: `No ${many} match`,
        body: 'Try other words, or clear the search.',
        action: 'Clear search',
      },
      past: {
        title: `No more ${many}`,
        body: 'This page is past the end of the list.',
        action: 'Go to the first page',
      },
    },
  };
}

export const TEAMS: ListWords = {
  ...wordsOf('team', 'teams'),
  title: 'By team',
  list: 'Teams',
  search: 'Search teams by name',
};

export const COURSES: ListWords = {
  ...wordsOf('course', 'courses'),
  title: 'By course',
  list: 'Courses',
  search: 'Search courses by title',
};

/** The same list for a manager of some teams. */
export const COURSES_OF_TEAMS: ListWords = {
  ...COURSES,
  empty: {
    ...COURSES.empty,
    none: {
      ...COURSES.empty.none,
      body: 'They show here once someone in your teams is enrolled.',
    },
  },
};
