import {
  IMPORT_CHANGED_SINCE,
  type EnrolmentListCheckResponse,
  type EnrolmentListNote,
  type EnrolmentListReason,
  type EnrolmentListResponse,
  type EnrolmentListRow,
} from '@open-lms/contracts';
import { number } from '../../people/_copy/import';
import type { Refused } from '../../people/_import/send';
import * as A from './assign-file';
import { NOTES as ASSIGN_NOTES, REASONS as ASSIGN_REASONS, REASONS_IN_SHORT } from './assign-lines';

export const FROM_LIST = 'Use a list from another system';
export const LIST_TITLE = 'Update courses from another system';
export const LIST_LEAD =
  'Use the list another system keeps of who is in which course. You see what will change before anything is saved.';
export const FILE_HINT = 'A CSV file, or an IMS Enterprise XML file. Up to 5 MB and 20,000 lines.';
export const NOT_A_LIST =
  'This is not a CSV or an XML file. Export the list again, then choose that.';
export const COLUMNS_ABOUT =
  'In a CSV file, one line for each person and course. An XML file is used as the other system makes it.';
export const COLUMNS: readonly { name: string; about: string }[] = [
  { name: 'email', about: 'Of someone who is in People already. Nobody is added to People.' },
  { name: 'course', about: 'The title of a course that is here already.' },
  { name: 'change', about: 'Write add or remove.' },
];
export const EXAMPLE_FILE = 'course-list-example.csv';
export const EXAMPLE_ROWS = [
  ['email', 'course', 'change'],
  ['ana@example.com', 'Fire safety', 'add'],
  ['ben@example.com', 'Fire safety', 'remove'],
];

type Counts = EnrolmentListCheckResponse['counts'];
export const toGive = (counts: Counts): number => counts.new + counts.returns + counts.also;
export const toChange = (counts: Counts): number => toGive(counts) + counts.removes;
/** What is so already, whichever way the line asks for it. */
export const asItIs = (counts: Counts): number => counts.existing + counts.held + counts.gone;

const counted = (count: number, one: string): string =>
  `${number(count)} ${count === 1 ? one : `${one}s`}`;
const changes = (count: number): string => counted(count, 'change');

export const tilesOf = ({ counts }: EnrolmentListCheckResponse): [number, string][] => [
  [toGive(counts), 'to assign'],
  [counts.removes, 'to take away'],
  [asItIs(counts) + counts.stays, 'stay as they are'],
  [counts.refused, "can't be used"],
];

export const REFUSED_ABOUT =
  'These are left out. Fix them where the list comes from, then choose it again.';
export const REMOVES_TITLE = 'To take away';
export const REMOVES_ABOUT =
  'An earlier list gave these courses. What people did in them, and what they completed, is kept.';
export const RETURNS_TITLE = A.RETURNS_TITLE;
export const STAYS_TITLE = 'Given by hand, so they stay';
export const STAYS_ABOUT =
  'The list says to remove these, but someone here assigned them, or the person joined. To take one away, open the course and go to its People tab.';
export const SAME_TITLE = 'Nothing to change';

export const NOTHING_NEW = 'Nothing to save: everything in this list is so already.';
export const NOTHING_GOOD = A.NOTHING_GOOD;
export const nothingText = ({ counts }: EnrolmentListCheckResponse): string =>
  asItIs(counts) + counts.stays > 0 ? NOTHING_NEW : NOTHING_GOOD;
export const takesWarning = (count: number): string =>
  count === 1
    ? 'Saving takes 1 course away from a person. Check it below.'
    : `Saving takes courses away on ${number(count)} lines. Check them below.`;

/** Null when nobody gets a course, so there is nothing to say about emails. */
export function emailsText({ counts, courseEmails }: EnrolmentListCheckResponse): string | null {
  if (toGive(counts) === 0) {
    return null;
  }
  return courseEmails
    ? `${A.EMAILS_ON} Nobody is emailed about a course that is taken away.`
    : A.EMAILS_OFF;
}
export const saveLabel = (counts: Counts): string => `Save ${changes(toChange(counts))}`;
export const savingTitle = (counts: Counts): string => `Saving ${changes(toChange(counts))}`;
export const FINDING_ABOUT =
  'The connection was cut. This page asks again every few seconds, for up to 3 minutes. Nothing is changed twice.';
export const UNSURE =
  'The connection was cut before the answer came. Check the file again: it shows what is still to change, and nothing is changed twice.';

/** After a lost answer the earlier try can have saved it, so nothing is left for this one. */
export function savedTitle({ given, taken }: EnrolmentListResponse, lost: boolean): string {
  const count = given + taken;
  if (count > 0) {
    return `${changes(count)} saved`;
  }
  return lost ? 'Everything in the list is saved' : 'Nothing new was saved';
}
export function savedText({ given, taken, stays, leftOut }: EnrolmentListResponse): string {
  const said = [
    given > 0 ? `${number(given)} assigned.` : '',
    taken > 0 ? `${number(taken)} taken away.` : '',
    stays > 0 ? `${number(stays)} given by hand, so kept.` : '',
    leftOut > 0 ? `${counted(leftOut, 'line')} left out.` : '',
  ];
  return said.filter(Boolean).join(' ');
}
export const ANOTHER = 'Use another list';

export const LEAVING = A.LEAVING;
export const LEAVING_UNSURE = {
  ...A.LEAVING_UNSURE,
  message:
    'This page asks whether your file was saved, and sends it again if it was not. If you leave, it stops asking, and the file may not be saved. To find out later, check the same file again: nothing is changed twice.',
} as const;

type Format = EnrolmentListCheckResponse['format'];
/** An XML file has no lines to look for, so each membership is counted. */
export const placeLabel = (format: Format, line: number): string =>
  `${format === 'xml' ? 'Entry' : 'Line'} ${number(line)}`;

export const NOTES: Readonly<Record<EnrolmentListNote, string>> = {
  ...ASSIGN_NOTES,
  rule_keeps:
    'They keep the course: a group, a team, another course or a learning path gives it too.',
};
const REASONS: Readonly<Record<EnrolmentListReason, string>> = {
  ...ASSIGN_REASONS,
  bad_change: 'It does not say whether to add or to remove. Write add or remove.',
  not_learner: 'Not a learner. Teachers, other roles and whole groups are not read from a list.',
};
export const REASONS_SHORT: Readonly<Record<EnrolmentListReason, string>> = {
  ...REASONS_IN_SHORT,
  bad_change: 'Not clear whether to add or to remove',
  not_learner: 'Not a learner',
};
export const reasonText = (format: Format, { reason, otherLine }: EnrolmentListRow): string => {
  if (reason === 'duplicate' && otherLine) {
    const other = placeLabel(format, otherLine).toLowerCase();
    return `This person and course are on ${other} too. Only ${other} counts.`;
  }
  return reason ? REASONS[reason] : '';
};

/** Under a course whose line asks for what is so already. */
export const SAME_NOTES: Readonly<Partial<Record<EnrolmentListRow['outcome'], string>>> = {
  also: 'They have this course already, but not directly. Saving assigns it to them too.',
  existing: 'Has it already.',
  held: 'To be removed, but a group, a team, another course or a learning path gives it.',
  gone: 'To be removed, and does not have it.',
};

const PROBLEMS = {
  'file.empty': 'It names nobody to add to a course or to remove.',
  'file.columns':
    'The first line must name the columns email, course and change, each once. If there is a title above the column names, delete it.',
} as const;
const CHANGED_SINCE =
  'Someone or something in this list was changed after the check, so nothing was saved. Check the file again to see what it would do now.';

/** Why a list was not checked or saved, in words of our own. */
export function refusalText(why: Refused): string {
  if (why.problems.includes(IMPORT_CHANGED_SINCE)) {
    return CHANGED_SINCE;
  }
  const own = Object.entries(PROBLEMS).find(([problem]) => why.problems.includes(problem));
  return own ? own[1] : A.refusalText(why);
}
