import {
  companyLimitMessage,
  IMPORT_CHANGED_SINCE,
  IMPORT_LIMITS,
  type ImportFileProblem,
} from '@open-lms/contracts';
import { CHANGED_MESSAGE, CLOSED_MESSAGE } from '../../../_ui/state-copy';
import { number, TOO_BIG } from './import';

const UNREADABLE =
  'It cannot be read. It may have been moved or changed. Choose it again, or choose another.';
const FILE_PROBLEMS: Readonly<Record<ImportFileProblem, string>> = {
  'file.empty': 'It has no people in it. Add a line for each person under the first line.',
  'file.encoding':
    'It is not a text file. In Excel or Google Sheets, save or download it as CSV, then choose that.',
  'file.columns':
    'Its first line has to name the columns, each once, and one of them has to be email. Commas, semicolons and tabs between columns all work.',
  'file.quotes': 'A quote in it is opened and never closed. Fix that line, then choose it again.',
  'file.lines': `It has more than ${number(IMPORT_LIMITS.lines)} people. Split it into smaller files.`,
};
const ANSWERS: Readonly<Record<string, string>> = {
  company_closed: CLOSED_MESSAGE,
  company_changed: CHANGED_MESSAGE,
  payload_too_large: TOO_BIG,
  conflict:
    'Another change to people is still running, maybe an earlier import of this file. Nothing was saved this time. Wait a minute, then check the file again.',
  forbidden:
    'You can no longer add or change people, or give a role this file names. Your roles may have changed.',
  unauthenticated: 'Your session has ended. Sign in again in another tab, then try again here.',
  auth_unavailable: 'Your sign-in could not be checked just now. Try again in a minute.',
  unreachable: 'The LMS could not be reached. Check your connection, then try again.',
  file_unreadable: UNREADABLE,
};
const UNKNOWN = 'Something went wrong on our side. Try again in a moment.';
const CHANGED_SINCE =
  'Someone in this file was changed after the check, so nothing was added or changed. Check the file again to see what it would do now.';
const known = (texts: Readonly<Record<string, string>>, code: string): string | undefined =>
  Object.hasOwn(texts, code) ? texts[code] : undefined;

/** Why a file was not checked or imported, in words of our own. */
export function refusalText({
  code,
  problems,
  limit,
  refused,
}: {
  code: string;
  problems: readonly string[];
  limit?: number;
  refused?: number;
}): string {
  if (code === 'company_people_limit' && limit) {
    return companyLimitMessage('people', limit, refused);
  }
  if (problems.includes(IMPORT_CHANGED_SINCE)) {
    return CHANGED_SINCE;
  }
  const named = problems.map((problem) => known(FILE_PROBLEMS, problem)).find(Boolean);
  return named ?? known(ANSWERS, code) ?? UNKNOWN;
}
