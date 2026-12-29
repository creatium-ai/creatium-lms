import {
  ASSIGN_FILE_LIMITS,
  IMPORT_CHANGED_SINCE,
  type AssignFileCheckResponse,
  type AssignFileResponse,
  type ImportFileProblem,
} from '@open-lms/contracts';
import { number, TOO_BIG } from '../../people/_copy/import';
import { ANY_FILE, ANY_PROBLEM, known, UNKNOWN } from '../../people/_copy/import-refusal';
import type { Refused } from '../../people/_import/send';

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
  MARKED,
  NOT_CSV,
  REFUSED_TITLE,
  TOO_BIG,
} from '../../people/_copy/import';

export const ASSIGN_FROM_FILE = 'Assign from a spreadsheet';
export const ASSIGN_TITLE = 'Assign courses from a spreadsheet';
export const ASSIGN_LEAD =
  'Give many people their courses at once. You see what will happen before anything is saved.';

export const FILE_HINT = `In Excel or Google Sheets, save or download your sheet as CSV first. Up to 5 MB and ${number(ASSIGN_FILE_LIMITS.lines)} lines.`;
export const CHOOSE_TITLE = 'Choose your file';
export const COLUMNS_ABOUT =
  'One line for each person and course. The first line names the columns, in any order. Email and course have to be there. Dates are used for new assignments only.';
export const COLUMNS: readonly { name: string; about: string }[] = [
  { name: 'email', about: 'Of someone who is in People already.' },
  {
    name: 'course',
    about: 'Its title. If several courses have that title, paste the address of its page.',
  },
  {
    name: 'due date',
    about: 'Like 2027-01-14. Leave it empty for none. In Excel, set the column to Text first.',
  },
  {
    name: 'access ends',
    about: 'The last day they can open the course. Leave it empty for no end.',
  },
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

const AGAIN = 'choose it again. Nobody gets a course twice.';
export const refusedAbout = (canSave: boolean): string =>
  canSave
    ? `You can save the other lines now. Then fix these in your own file and ${AGAIN}`
    : `Fix these in your own file, then ${AGAIN}`;
export const RETURNS_TITLE = 'Getting a course back';
export const RETURNS_ABOUT =
  'The course was taken from these people before. Saving gives it back, with what they had done in it.';
/** Those who get a course back are listed apart, and count as "to assign" too. */
export const saveTitle = (returns: number): string =>
  returns > 0 ? 'Other courses to assign' : 'To assign';
/** The number that has to match the counts at the top, also while only some lines are shown. */
export const withCount = (title: string, count: number): string => `${title} (${number(count)})`;
const CHANGE_DATE = 'To change a date, open the course and go to its People tab.';
export const EXISTING_TITLE = 'Already assigned';
export const EXISTING_ABOUT = `Nothing changes for them, even if the file has other dates. ${CHANGE_DATE}`;

const EMAIL_WAITS =
  'It waits for people who are not invited yet, and for courses that are not published.';
export const EMAILS_ON = `People get one email about their new courses, about 10 minutes after you save. ${EMAIL_WAITS}`;
export const EMAILS_OFF = 'Nobody gets an email about this. Course emails are turned off.';
/** Not everybody gets an email: not for a course they have already, nor for one they completed. */
export const emailsSomeone = ({ counts, rows, courseEmails }: AssignFileCheckResponse): boolean =>
  courseEmails &&
  (counts.new > 0 ||
    // The check sends every line that gives a course back.
    rows.some(({ outcome, notes }) => outcome === 'returns' && !notes.includes('completed')));
/** For course emails that are on, when nobody of the file gets one. */
export const EMAILS_NONE =
  'Nobody gets an email about this: they have these courses already, or completed them before.';
export const noEmails = ({ courseEmails }: AssignFileCheckResponse): string =>
  courseEmails ? EMAILS_NONE : EMAILS_OFF;
export const EMAILS_SENT = `People get one email about their new courses in about 10 minutes. ${EMAIL_WAITS}`;
export const NOTHING_NEW = 'Nothing to save: every line that can be used is assigned already.';
export const NOTHING_GOOD = 'No line can be used, so there is nothing to save.';

export const checkTitle = (file: string): string => `Check ${file}`;
/** Said while there is something to save. Else the page says that there is not. */
export const CHECK_ABOUT = 'Nothing is saved yet. Look at the lines below before you save.';

export const returnsWarning = (count: number): string =>
  count === 1
    ? 'On 1 line, saving gives back a course that was taken from the person. Check it below.'
    : `On ${number(count)} lines, saving gives back a course that was taken from the person. Check them below.`;
export const daysWarning = (count: number): string =>
  count === 1
    ? 'On 1 line, a date in the file does not count now, because the person has the course already.'
    : `On ${number(count)} lines, a date in the file does not count now, because these people have the course already.`;

export function saveLabel(counts: Counts): string {
  const main = `Save ${assignments(toSave(counts))}`;
  return counts.refused > 0 ? `${main}, leave out ${lines(counts.refused)}` : main;
}

export const refusedFile = (file: string): string => `Nothing was saved from ${file}`;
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

export const savedTitle = (count: number): string =>
  count === 0 ? 'Nothing new was saved' : `${assignments(count)} saved`;
/** For a lost answer: all is there now, and nobody can tell whether this page or someone else did it. */
export const thereTitle = (count: number): string =>
  `${assignments(count)} ${count === 1 ? 'is' : 'are'} in place`;
export const THERE = `The connection was cut before the answer came, so someone else may have made some of them. Then the dates they chose stay, not those in your file. To check a date, open the course and go to its People tab.`;
export function restText({ existing, leftOut }: AssignFileResponse): string {
  const had =
    existing > 0 ? `${number(existing)} ${existing === 1 ? 'was' : 'were'} assigned already.` : '';
  return [had, leftOut > 0 ? `${lines(leftOut)} left out.` : ''].filter(Boolean).join(' ');
}
export const SEE_COURSES = 'See your courses';
export const ANOTHER = 'Assign from another file';

export const LEAVING = {
  title: 'Leave while this is being saved?',
  message:
    'If your file has reached the server, it is saved without this page. You will not see the result here.',
  confirmLabel: 'Leave',
  cancelLabel: 'Stay here',
} as const;
/** For after a lost answer, when only this page would send the file again. */
export const LEAVING_UNSURE = {
  ...LEAVING,
  title: 'Leave before we know?',
  message:
    'This page asks whether your file was saved, and sends it again if it was not. If you leave, it stops asking, and the file may not be saved. To find out later, check the same file again: nobody gets a course twice.',
} as const;

const PROBLEMS: Readonly<Record<ImportFileProblem, string>> = {
  ...ANY_PROBLEM,
  'file.empty': 'It has nobody in it. Add a line for each person and course under the first line.',
  'file.columns':
    'The first line must have one column called email and one called course. Use each column name only once. If there is a title above the column names, delete it.',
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
