import {
  companyLimitMessage,
  IMPORT_CHANGED_SINCE,
  SPREADSHEET_LIMITS,
  type ImportFileProblem,
  type SpreadsheetColumn,
  type SpreadsheetCourse,
  type SpreadsheetFault,
} from '@open-lms/contracts';
import { lineLabel, number } from '../../people/_copy/import';
import {
  ANY_FILE,
  ANY_PROBLEM,
  known,
  problemText,
  UNKNOWN,
} from '../../people/_copy/import-refusal';

export {
  CHECK_AGAIN,
  CHECKING_ABOUT,
  checkingFile,
  CHOOSE_ANOTHER,
  CHOOSE_FILE,
  DROP_HERE,
  FILE_LABEL,
  GET_EXAMPLE,
  GUESSED_LETTERS,
  ignoredCopy,
  IMPORT_ANOTHER,
  NOT_CSV,
  refusedFile,
} from '../../people/_copy/import';

export const FROM_SPREADSHEET = 'From a spreadsheet';
export const SPREADSHEET_TITLE = 'Courses from a spreadsheet';
export const SPREADSHEET_LEAD =
  'Make many courses at once. You see what will happen before anything is saved.';

const counted = (count: number, one: string): string =>
  `${number(count)} ${count === 1 ? one : `${one}s`}`;
export const courses = (count: number): string => counted(count, 'course');

export const FILE_HINT = `CSV, up to 1 MB, ${SPREADSHEET_LIMITS.courses} courses and ${number(SPREADSHEET_LIMITS.lines)} lessons.`;
export const TOO_BIG = 'This file is over 1 MB. Split it into smaller files.';

export const COLUMNS_TITLE = 'What the file needs';
export const COLUMNS_ABOUT =
  'One line for each lesson. The first line names the columns, in any order. Course, lesson and address have to be there.';
export const COLUMNS: readonly { name: SpreadsheetColumn; about: string }[] = [
  { name: 'course', about: 'The title of the course, on every line of it.' },
  { name: 'lesson', about: 'The title of the lesson.' },
  { name: 'address', about: 'Where the lesson opens. It starts with https://.' },
  { name: 'module', about: 'On every line of a course, or on none.' },
  { name: 'kind', about: 'Link, coach, roleplay or assessment. Empty is a link.' },
  { name: 'description', about: 'Of the course. Once is enough.' },
  { name: 'category', about: 'Of the course. Once is enough.' },
];
const FIRE = 'Fire safety';
export const EXAMPLE_FILE = 'courses-example.csv';
export const EXAMPLE_ROWS: readonly (readonly string[])[] = [
  ['course', 'description', 'category', 'module', 'lesson', 'kind', 'address'],
  [
    FIRE,
    'What to do when the alarm goes.',
    'Safety',
    'Before a fire',
    'Know your exits',
    'link',
    'https://example.com/exits',
  ],
  [
    FIRE,
    '',
    '',
    'Before a fire',
    'Ask about extinguishers',
    'coach',
    'https://example.com/extinguishers',
  ],
  [FIRE, '', '', 'After a fire', 'Check what you know', 'assessment', 'https://example.com/check'],
  ['Your first week', '', '', '', 'Meet your team', 'link', 'https://example.com/team'],
];

export const COUNTS_LABEL = 'What is in the file';
export const LESSONS = (count: number): string => (count === 1 ? 'lesson' : 'lessons');
export const COURSES_WORD = (count: number): string => (count === 1 ? 'course' : 'courses');
export const TO_FIX = 'to fix';

export const FAULTS_TITLE = 'What to fix in the file';
export const FAULTS_ABOUT =
  'Nothing can be saved until every line is right. Fix them in your file, then choose it again.';
const named = (column: SpreadsheetColumn): string =>
  column.charAt(0).toUpperCase() + column.slice(1);
export const faultPlace = ({ line, column }: SpreadsheetFault): string =>
  column ? `${lineLabel(line)} · ${named(column)}` : lineLabel(line);

export const COURSES_LABEL = 'Courses to make';
export const HERE_ALREADY = 'You have a course with this title.';
export const insideOf = ({ modules, lessons }: SpreadsheetCourse): string =>
  `${counted(modules, 'module')}, ${counted(lessons, 'lesson')}`;
/** Not how many there will be: a title can be here more than once, and the check does not say so. */
export const sameTitle = (count: number): string => {
  const [which, adds] =
    count === 1
      ? ['one of these titles', 'another course']
      : [`${number(count)} of these titles`, 'another course for each'];
  return `You already have ${which}. What you have stays as it is, and this adds ${adds}. All are saved as drafts.`;
};
export const DRAFTS_ONLY = 'They are saved as drafts. Nothing is published and nobody is enrolled.';
export const saveLabel = (count: number): string =>
  `Save ${courses(count)} as ${count === 1 ? 'a draft' : 'drafts'}`;

export const savingTitle = (count: number): string => `Saving ${courses(count)}`;
export const SAVING_ABOUT = 'This takes a few seconds. Keep this page open. The result shows here.';
export const FINDING_TITLE = 'Finding out what was saved';
export const FINDING_ABOUT =
  'The connection was cut. This page asks again every few seconds, for up to 3 minutes. No course is made twice.';
export const UNSURE_TITLE = 'We cannot tell yet what was saved';
export const UNSURE =
  'The connection was cut before the answer came. Look at your courses first: if these are there, all of them were saved.';

export const savedTitle = (count: number): string =>
  `${courses(count)} saved as ${count === 1 ? 'a draft' : 'drafts'}`;
export const SAVED_ABOUT = 'Look them over, then publish the ones that are ready.';
export const SEE_DRAFTS = 'See your drafts';

export const LEAVING = {
  title: 'Leave while courses are being saved?',
  message: 'The import goes on without this page, but you will not see its result here.',
  confirmLabel: 'Leave',
  cancelLabel: 'Stay here',
} as const;

export const TOO_MANY_CATEGORIES = 'company_categories_limit';
const PROBLEMS: Readonly<Record<ImportFileProblem, string>> = {
  ...ANY_PROBLEM,
  'file.empty': 'It has no courses in it. Add a line for each lesson under the first line.',
  'file.columns':
    'Its first line has to name the columns, each once, with course, lesson and address among them. Commas, semicolons and tabs between columns all work.',
  'file.lines': `It has more than ${number(SPREADSHEET_LIMITS.lines)} lessons. Split it into smaller files.`,
};
const ANSWERS: Readonly<Record<string, string>> = {
  ...ANY_FILE,
  payload_too_large: TOO_BIG,
  forbidden: 'You can no longer make courses. Your roles may have changed.',
  conflict:
    'Another change is being made right now. Nothing was saved. Wait a minute, then check the file again.',
};
const CHANGED_SINCE =
  'Your courses were changed after the check, so nothing was saved. Check the file again to see what it would do now.';

/** Why a file of courses was not checked or saved, in words of our own. */
export function refusalText({
  code,
  problems,
  line,
  limit,
}: {
  code: string;
  problems: string[];
  line?: number;
  limit?: number;
}): string {
  if (code === TOO_MANY_CATEGORIES && limit) {
    return `Nothing was saved. ${companyLimitMessage('categories', limit)}`;
  }
  if (problems.includes(IMPORT_CHANGED_SINCE)) {
    return CHANGED_SINCE;
  }
  return problemText(PROBLEMS, { problems, line }) ?? known(ANSWERS, code) ?? UNKNOWN;
}
