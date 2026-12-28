import {
  ASSIGN_FILE_LIMITS,
  IMPORT_CHANGED_SINCE,
  type AssignFileCheckResponse,
  type AssignFileNote,
  type AssignFileReason,
  type AssignFileResponse,
  type AssignFileRow,
  type ImportFileProblem,
} from '@open-lms/contracts';
import { lineLabel, number, TOO_BIG } from '../../people/_copy/import';
import { ANY_FILE, ANY_PROBLEM, known, UNKNOWN } from '../../people/_copy/import-refusal';
import type { Refused } from '../../people/_import/send';
import { readableDate } from '../_course/model';

export {
  CHECK_AGAIN,
  CHECKING_ABOUT,
  checkingFile,
  CHOOSE_ANOTHER,
  CHOOSE_FILE,
  COLUMNS_TITLE,
  COUNTS_LABEL,
  DROP_HERE,
  FILE_LABEL,
  GET_EXAMPLE,
  GET_REFUSED,
  getLeftOut,
  GUESSED_LETTERS,
  ignoredCopy,
  lineLabel,
  MARKED,
  NOT_CSV,
  refusedFile,
  REFUSED_TITLE,
  TOO_BIG,
} from '../../people/_copy/import';

export const ASSIGN_FROM_FILE = 'Assign from a spreadsheet';
export const ASSIGN_TITLE = 'Assign courses from a spreadsheet';
export const ASSIGN_LEAD =
  'Give many people their courses at once. You see what will happen before anything is saved.';

export const FILE_HINT = `CSV, up to 5 MB and ${number(ASSIGN_FILE_LIMITS.lines)} lines.`;
export const COLUMNS_ABOUT =
  'One line for each person and course. The first line names the columns, in any order. Email and course have to be there.';
export const COLUMNS: readonly { name: string; about: string }[] = [
  { name: 'email', about: 'Of someone who is in People already.' },
  {
    name: 'course',
    about: 'Its title. If several courses have that title, paste the address of its page.',
  },
  { name: 'due date', about: 'Like 2027-01-14. Leave it empty for none.' },
  { name: 'access ends', about: 'The last day they can open it. Leave it empty for no end.' },
];

const YEAR_LENGTH = 4;
/** Days still to come whenever the example is taken, as a day that passed cannot be saved. */
export function exampleRows(now = new Date()): string[][] {
  const next = Number(now.toISOString().slice(0, YEAR_LENGTH)) + 1;
  return [
    ['email', 'course', 'due date', 'access ends'],
    ['ana@example.com', 'Fire safety', `${next}-01-31`, ''],
    ['ana@example.com', 'Your first week', '', ''],
    ['ben@example.com', 'Fire safety', `${next}-01-31`, `${next}-06-30`],
  ];
}
export const EXAMPLE_FILE = 'assign-courses-example.csv';

type Counts = AssignFileCheckResponse['counts'];
/** All that is saved, whichever way the course comes to them. */
export const toSave = (counts: Pick<Counts, 'new' | 'returns' | 'also'>): number =>
  counts.new + counts.returns + counts.also;

const counted = (count: number, one: string): string =>
  `${number(count)} ${count === 1 ? one : `${one}s`}`;
const assignments = (count: number): string => counted(count, 'assignment');
const lines = (count: number): string => counted(count, 'line');

export const TILES = { save: 'to assign', existing: 'already assigned', refused: "can't be used" };

export const REFUSED_ABOUT =
  'These are left out. Fix them, then choose the file again. Nobody gets a course twice.';
export const RETURNS_TITLE = 'Getting a course back';
export const RETURNS_ABOUT =
  'The course was taken from these people before. Saving gives it back, with what they had done in it.';
export const SAVE_TITLE = 'To assign';
export const EXISTING_TITLE = 'Already assigned';
export const EXISTING_ABOUT = 'Nothing changes for them: not their dates, and not their progress.';

export const EMAILS_ON =
  'Each person gets one email about their new courses, about 10 minutes after you save.';
export const EMAILS_OFF = 'Nobody gets an email about this. Course emails are turned off.';
export const EMAILS_SENT =
  'Each person gets one email about their new courses in about 10 minutes.';
export const NOTHING_NEW =
  'Everyone in this file has their courses already. There is nothing to save.';
export const NOTHING_GOOD = 'No line can be used, so there is nothing to save.';

export function saveLabel(counts: Counts): string {
  const main = `Save ${assignments(toSave(counts))}`;
  return counts.refused > 0 ? `${main}, leave out ${lines(counts.refused)}` : main;
}

/** The days a line gives, in words, so that a day and a month in the wrong order are seen. */
export const daysText = ({ due, ends }: Pick<AssignFileRow, 'due' | 'ends'>): string =>
  [due ? `Due ${readableDate(due)}` : '', ends ? `Access ends ${readableDate(ends)}` : '']
    .filter(Boolean)
    .join(' · ');

export const NO_EMAIL = 'No email';
export const ALSO_NOTE =
  'They have it through a group, team or learning path. This keeps it theirs.';
export const NOTES: Readonly<Record<AssignFileNote, string>> = {
  not_published: 'Not published yet. They see it once it is.',
  not_signed_in: 'Has not signed in yet.',
  keeps_days: 'The file has another date. They keep the one they have.',
  access_ended: 'Their access has ended. Change that on the People tab of the course.',
};

const REASONS: Readonly<Record<AssignFileReason, string>> = {
  extra_cells: 'It has more cells than there are columns. Put quotes around a cell with a comma.',
  no_person: 'It has no email.',
  unknown_person: 'Nobody in People has this email. Add them first.',
  deactivated: 'This person is deactivated. Reactivate them on their page first.',
  no_course: 'It has no course.',
  unknown_course: 'You have no course with this title.',
  ambiguous_course: 'Several courses have this title. Paste the address of the right one instead.',
  duplicate: 'This person and course are on an earlier line.',
  bad_due: 'The due date is not a day. Write it like 2027-01-14.',
  bad_end: 'The day access ends is not a day. Write it like 2027-01-14.',
  unclear_date: 'It is not clear which number is the month. Write the date like 2027-01-14.',
  due_passed: 'The due date has passed.',
  end_passed: 'The day access ends has passed.',
  due_after_end: 'The due date is after the day access ends.',
};
export const reasonText = ({ reason, otherLine }: AssignFileRow): string => {
  if (reason === 'duplicate' && otherLine) {
    return `This person and course are on ${lineLabel(otherLine).toLowerCase()} too.`;
  }
  return reason ? REASONS[reason] : '';
};

export const LEFT_OUT_FILE = 'lines-left-out.csv';

export const savingTitle = (count: number): string => `Saving ${assignments(count)}`;
const LONG = 2000;
export const savingAbout = (count: number): string =>
  `${
    count < LONG ? 'This takes a few seconds.' : 'For a file this long it can take up to a minute.'
  } Keep this page open. The result shows here.`;
export const FINDING_TITLE = 'Finding out what was saved';
export const FINDING_ABOUT =
  'The connection was cut. This page asks again every few seconds, for up to 3 minutes. Nobody gets a course twice.';
export const UNSURE_TITLE = 'We cannot tell yet what was saved';
export const UNSURE =
  'The connection was cut before the answer came. Check the file again: it shows what is saved, and saving once more gives nobody a course twice.';

export const savedTitle = (count: number): string => `${assignments(count)} saved`;
export function restText({ existing, leftOut }: AssignFileResponse): string {
  const had =
    existing > 0 ? `${number(existing)} ${existing === 1 ? 'was' : 'were'} assigned already.` : '';
  return [had, leftOut > 0 ? `${lines(leftOut)} left out.` : ''].filter(Boolean).join(' ');
}
export const SEE_COURSES = 'See your courses';
export const ANOTHER = 'Assign from another file';

export const LEAVING = {
  title: 'Leave while this is being saved?',
  message: 'The saving goes on without this page, but you will not see its result here.',
  confirmLabel: 'Leave',
  cancelLabel: 'Stay here',
} as const;

const PROBLEMS: Readonly<Record<ImportFileProblem, string>> = {
  ...ANY_PROBLEM,
  'file.empty': 'It has nobody in it. Add a line for each person and course under the first line.',
  'file.columns':
    'Its first line has to name the columns, each once, with email and course among them. Commas, semicolons and tabs between columns all work.',
  'file.lines': `It has more than ${number(ASSIGN_FILE_LIMITS.lines)} lines. Split it into smaller files.`,
};
const ANSWERS: Readonly<Record<string, string>> = {
  ...ANY_FILE,
  payload_too_large: TOO_BIG,
  forbidden: 'You can no longer assign courses. Your roles may have changed.',
  conflict:
    'Another change is being made right now. Nothing was saved. Wait a minute, then check the file again.',
};
const CHANGED_SINCE =
  'Someone or something in this file was changed after the check, so nothing was saved. Check the file again to see what it would do now.';

/** Why a file was not checked or saved, in words of our own. */
export function refusalText({ code, problems }: Refused): string {
  if (problems.includes(IMPORT_CHANGED_SINCE)) {
    return CHANGED_SINCE;
  }
  const said = problems.map((problem) => known(PROBLEMS, problem)).find(Boolean);
  return said ?? known(ANSWERS, code) ?? UNKNOWN;
}
