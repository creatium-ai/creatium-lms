import {
  companyLimitMessage,
  IMPORT_CHANGED_SINCE,
  IMPORT_FIELDS_CHANGED,
  IMPORT_LIMITS,
  type ImportFileProblem,
} from '@open-lms/contracts';
import { CHANGED_MESSAGE, CLOSED_MESSAGE } from '../../../_ui/state-copy';
import { number, TOO_BIG } from './import';

const UNREADABLE =
  'It cannot be read. It may have been moved or changed. Choose it again, or choose another.';
/** What is wrong with a file whatever it holds. */
export const ANY_PROBLEM = {
  'file.encoding':
    'It is not a text file. In Excel or Google Sheets, save or download it as CSV, then choose that.',
  'file.quotes': 'A quote in it is opened and never closed. Fix that line, then choose it again.',
  'file.xml':
    'Its XML cannot be read. Export it again from the other system as IMS Enterprise, without a DOCTYPE.',
} as const;
const FILE_PROBLEMS: Readonly<Record<ImportFileProblem, string>> = {
  ...ANY_PROBLEM,
  'file.empty': 'It has no people in it. Add a line for each person under the first line.',
  'file.columns':
    'Its first line has to name the columns, each once, and one of them has to be email. Commas, semicolons and tabs between columns all work.',
  'file.lines': `It has more than ${number(IMPORT_LIMITS.lines)} people. Split it into smaller files.`,
};
/** Answers that say the same whatever the file holds. */
export const ANY_FILE: Readonly<Record<string, string>> = {
  company_closed: CLOSED_MESSAGE,
  company_changed: CHANGED_MESSAGE,
  unauthenticated: 'Your session has ended. Sign in again in another tab, then try again here.',
  auth_unavailable: 'Your sign-in could not be checked just now. Try again in a minute.',
  unreachable: 'The LMS could not be reached. Check your connection, then try again.',
  file_unreadable: UNREADABLE,
};
const ANSWERS: Readonly<Record<string, string>> = {
  ...ANY_FILE,
  payload_too_large: TOO_BIG,
  conflict:
    'Another change to people is still running, maybe an earlier import of this file. Nothing was saved this time. Wait a minute, then check the file again.',
  forbidden:
    'You can no longer add or change people, or give a role this file names. Your roles may have changed.',
};
export const UNKNOWN = 'Something went wrong on our side. Try again in a moment.';
const CHANGED_SINCE =
  'Someone in this file was changed after the check, so nothing was added or changed. Check the file again to see what it would do now.';
const FIELDS_CHANGED =
  'One of your own fields that this file fills was added, renamed or deleted after the check, so nothing was added or changed. Check the file again to see what it would do now.';
/** Closed quotes come in pairs, so the one left over can also be the fault of one before it. */
const openQuote = (line: number): string =>
  `A quote that opens on line ${number(line)} is never closed. Fix that line, or a quote above it, then choose the file again.`;
const unclearColumn = (column: number): string =>
  `Column ${number(column)} could fill more than one of your own fields, as their names differ only in a ' before a sign such as +. Rename one of those fields, write the right name above the column, then choose the file again.`;
export const known = (texts: Readonly<Record<string, string>>, code: string): string | undefined =>
  Object.hasOwn(texts, code) ? texts[code] : undefined;

/** What is wrong with the file as a whole, and on which line when that is known. */
export const problemText = (
  texts: Readonly<Record<string, string>>,
  { problems, line }: { problems: readonly string[]; line?: number },
): string | undefined =>
  line && problems.includes('file.quotes')
    ? openQuote(line)
    : problems.map((problem) => known(texts, problem)).find(Boolean);

/** Why a file was not checked or imported, in words of our own. */
export function refusalText({
  code,
  problems,
  line,
  column,
  limit,
  refused,
}: {
  code: string;
  problems: readonly string[];
  line?: number;
  column?: number;
  limit?: number;
  refused?: number;
}): string {
  if (code === 'company_people_limit' && limit) {
    return companyLimitMessage('people', limit, refused);
  }
  if (problems.includes(IMPORT_CHANGED_SINCE)) {
    return CHANGED_SINCE;
  }
  if (problems.includes(IMPORT_FIELDS_CHANGED)) {
    return FIELDS_CHANGED;
  }
  if (column && problems.includes('file.columns')) {
    return unclearColumn(column);
  }
  return problemText(FILE_PROBLEMS, { problems, line }) ?? known(ANSWERS, code) ?? UNKNOWN;
}
