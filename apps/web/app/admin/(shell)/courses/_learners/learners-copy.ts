import { LEARNERS_FILE_ROWS, type LearnerStatus } from '@open-lms/contracts';
import type { FileProblem } from '../../../_ui/useFileExport';
import type { ListProblem } from '../_list/load';
import type { ChosenAmong } from './learner-filter';

export const LEARNERS_COPY = {
  title: 'Learners',
  table: 'Learners of this course',
  /** Above the list: people who were removed stay in it. */
  everyone: 'Everyone enrolled, now or before.',
  teams: 'People of your teams who are enrolled, now or before.',
  pages: 'Pages of learners',
  emptyTitle: 'Nobody is enrolled yet',
  emptyCanEnrol: 'Enroll people, and their progress shows here.',
  emptyReadOnly: 'Progress shows here once people are enrolled.',
  hidden:
    'Your role manages courses. Admins enroll people, and admins and managers see who is enrolled and how far they are.',
  name: 'Name',
  progress: 'Progress',
  due: 'Due',
  /** After a date: "15 Dec 2026, overdue". */
  overdue: 'overdue',
  lastActive: 'Last active',
  timeSpent: 'Time spent',
  enrolled: 'Enrolled',
  score: 'Score',
  scores: 'Scores',
  showFewer: 'Show fewer',
  nothingYet: 'None',
  remove: 'Remove',
  removeFromCourse: 'Remove from course',
  enrolAgain: 'Enroll again',
  removed: 'Removed',
  /** Beside "Done": they take it again for a new certificate. */
  renewing: 'Renewing',
  alreadyRemoved: 'This person was no longer enrolled, or the course was deleted.',
  keptByRule:
    'This course is assigned to a group or team they are in, to everyone, or to people who finish a course that they finished. To remove them, change who it is assigned to, or the group or team they are in. If it is assigned to nobody, a learning path from before gives it to them, and whoever runs your LMS can take that away.',
  // The API gives one code for both.
  notRemoved:
    'Either the course is assigned to a group or team they are in, or comes after a course they finished, or another change was being made at that moment. Try again, and if they stay, change who it is assigned to, or the group or team they are in.',
  removeReview: 'Removal was not confirmed. Review the learner again before removing them.',
  removeBody:
    'They can no longer open the course. What they did so far is kept, and comes back if you enroll them again.',
} as const;

/** The words of the list, not those of the API. */
export const STATUS_WORDS: Readonly<Record<LearnerStatus, string>> = {
  all: 'All learners',
  finished: 'Done',
  late: 'Overdue',
  not_finished: 'Not done',
  not_started: 'Not started',
};

const NOT_ONE: Readonly<Record<LearnerStatus, string>> = {
  all: 'is in this course',
  finished: 'is done yet',
  late: 'is overdue',
  not_finished: 'still has this to do',
  not_started: 'still needs to start',
};

export const AMONG_COPY = {
  everyone: 'Everyone',
  gone: 'This team or group is gone, or you cannot see it',
  both: {
    field: 'Team or group',
    all: 'All teams and groups',
    search: 'Search teams and groups',
    failed: 'Teams and groups could not be searched just now. Try again.',
  },
  teams: {
    field: 'Team',
    all: 'All teams',
    search: 'Search teams',
    failed: 'Teams could not be searched just now. Try again.',
  },
} as const;

const KIND: Readonly<Record<ChosenAmong['kind'], string>> = {
  team: 'team',
  group: 'group',
  coursegroup: 'group',
  groupset: 'set',
};

/** On the button. Never the id, which says nothing. */
export const amongLabel = ({ name, kind }: ChosenAmong): string => name ?? `Chosen ${KIND[kind]}`;

/** "A team in Sales / North", under the name in the list. */
export const placeLine = ({ place = '' }: ChosenAmong): string =>
  place.charAt(0).toUpperCase() + place.slice(1);

const who = ({ name, kind }: ChosenAmong): string => name ?? `the chosen ${KIND[kind]}`;

/** Whose people the list has. Two teams can have one name, so it says where this one is. */
export function onlyText(among: ChosenAmong): string {
  const place = among.place ? `, ${among.place}` : '';
  return `Only ${who(among)}${place}${among.below ? ', and the teams below it' : ''}.`;
}

/** Why the filters leave nobody. */
export const nobody = (status: LearnerStatus, among: ChosenAmong | null): string =>
  `Nobody ${among ? `in ${who(among)} ` : ''}${NOT_ONE[status]}`;
export const SHOW_ALL = 'Show all learners';

export const EXPORT_COPY = { label: 'Export CSV', busy: 'Exporting' } as const;
export const EXPORT_PROBLEMS = {
  too_broad: `One file holds up to ${LEARNERS_FILE_ROWS.toLocaleString('en-US')} people. Show fewer with the filter, then export again.`,
  refused: 'You can no longer export these people. Reload the page to see why.',
  gone: 'There is no file: this course, team or group is gone, or you cannot see it. Reload the page.',
  failed: 'The file could not be made just now. Try again.',
} as const satisfies Record<FileProblem, string>;

export const learnersCount = (count: number): string =>
  count === 1 ? '1 learner on this page' : `${count} learners on this page`;

export const showAllScores = (count: number): string => `Show all ${count}`;

export const removeTitle = (name: string, course: string): string =>
  `Remove ${name} from ${course}?`;

export function learnersProblem(problem: ListProblem): string {
  switch (problem.kind) {
    case 'session':
      return 'Your session has changed. Reload the page to sign in again.';
    case 'forbidden':
      return 'You can no longer see who is enrolled. Your roles may have changed.';
    case 'unavailable':
      return 'The LMS could not be reached, so learners are not shown. Check your connection, then reload.';
    default:
      return problem.kind === 'error' && problem.requestId
        ? `Learners could not be shown. Reload the page. Reference ${problem.requestId}.`
        : 'Learners could not be shown. Reload the page.';
  }
}
