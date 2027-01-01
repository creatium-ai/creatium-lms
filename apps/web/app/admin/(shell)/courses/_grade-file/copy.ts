import {
  GRADE_FILE_LIMITS,
  IMPORT_CHANGED_SINCE,
  type GradeFileCheckResponse,
  type GradeFileReason,
  type GradeFileRow,
  type ImportFileProblem,
} from '@open-lms/contracts';
import { number } from '../../people/_copy/import';
import {
  ANY_FILE,
  ANY_PROBLEM,
  known,
  problemText,
  UNKNOWN,
} from '../../people/_copy/import-refusal';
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
  EMPTY_LINE,
  FILE_LABEL,
  GET_EXAMPLE,
  GET_REFUSED,
  getLeftOut,
  GUESSED_LETTERS,
  ignoredCopy,
  lineLabel,
  NOT_CSV,
  REFUSED_TITLE,
} from '../../people/_copy/import';

const counted = (count: number, one: string): string =>
  `${number(count)} ${count === 1 ? one : `${one}s`}`;
const scores = (count: number): string => counted(count, 'score');

export const GRADE_FILE_TITLE = 'Import scores';
export const LEAD = 'Correct many scores at once. You see what will happen before you save.';
export const BACK = 'Gradebook';
export const CHOOSE_TITLE = 'Choose your file';
export const FILE_HINT = `CSV, up to 1 MB and ${number(GRADE_FILE_LIMITS.lines)} lines.`;
export const TOO_BIG = 'This file is over 1 MB. Split it into smaller files.';
export const COLUMNS_ABOUT =
  'One line for each person and lesson. The first line names these columns, in any order.';
export const COLUMNS: readonly { name: string; about: string }[] = [
  { name: 'email', about: 'Of someone in this course.' },
  { name: 'lesson', about: 'Its title, as in the gradebook.' },
  { name: 'score', about: 'A whole number from 0 to 100.' },
  { name: 'reason', about: 'Why you change it, in a few words. Learners do not see it.' },
];
export const EXAMPLE_FILE = 'scores-example.csv';
export const EXAMPLE_ROWS: readonly (readonly string[])[] = [
  ['email', 'lesson', 'score', 'reason'],
  ['ana@example.com', 'Final test', '85', 'Taken on paper'],
  ['ben@example.com', 'Final test', '70', 'Marked again after a talk'],
];

export const checkTitle = (file: string): string => `Check ${file}`;
export const CHECK_ABOUT = 'Nothing is saved yet.';
export const TILES = { new: 'to save', existing: 'already there', refused: "can't be used" };
export const LEARNERS_SEE =
  'Learners see the new score and that a trainer changed it. Whoever reaches the pass grade this way completes the course.';
export const NEW_TITLE = 'Scores to save';
export const EXISTING_TITLE = 'Already there';
export const EXISTING_ABOUT = 'A trainer gave these scores before. Nothing changes.';
export const REFUSED_ABOUT = 'These are left out. Fix them in your file and choose it again.';
export const withCount = (title: string, count: number): string => `${title} (${number(count)})`;
export const NOTHING_NEW = 'Nothing to save: these scores are there already.';
export const NOTHING_GOOD = 'No line can be used, so there is nothing to save.';

export function saveLabel({ new: good, refused }: GradeFileCheckResponse['counts']): string {
  const main = `Save ${scores(good)}`;
  return refused > 0 ? `${main}, leave out ${counted(refused, 'line')}` : main;
}

export const REASONS: Readonly<Record<GradeFileReason, string>> = {
  extra_cells: 'Too many cells. Put a reason or title with a comma in quotes.',
  unknown_person: 'Nobody with this email is in this gradebook.',
  own: 'You cannot correct your own score.',
  unknown_lesson: 'No lesson with a score has this title.',
  ambiguous_lesson: 'Several lessons have this title. Correct this score in the gradebook.',
  bad_score: 'The score has to be a whole number from 0 to 100.',
  bad_reason: 'The reason is missing, or longer than 200 characters.',
  duplicate: 'The same person and lesson are on an earlier line.',
  not_started: 'This person has not started the lesson.',
  not_accepted: 'The work is not accepted yet. Give the score when you review it.',
};
export const reasonText = ({ reason, otherLine }: GradeFileRow): string =>
  reason === 'duplicate' && otherLine
    ? `The same person and lesson are on line ${number(otherLine)}.`
    : REASONS[reason ?? 'unknown_lesson'];

const WHOLE = 100;
/** "85%, now 40%": what it becomes, and what it is. */
export const changeText = ({ score, now }: GradeFileRow): string =>
  now === null ? `${score}%, no score yet` : `${score}%, now ${Math.round(now * WHOLE)}%`;

export const savingTitle = (count: number): string => `Saving ${scores(count)}`;
export const SAVING_ABOUT = 'This can take a few seconds. Keep this page open.';
export const FINDING_TITLE = 'Finding out what was saved';
export const FINDING_ABOUT = 'The answer got lost, so this page asks again. Keep it open.';
export const savedTitle = (count: number): string => `${scores(count)} saved`;
export const THERE_TITLE = 'These scores are saved';
export const leftOutText = (count: number): string | null =>
  count > 0 ? `${counted(count, 'line')} left out.` : null;
export const SEE_GRADEBOOK = 'See the gradebook';
export const ANOTHER = 'Import another file';
export const LEFT_OUT_FILE = 'scores-left-out.csv';

export const LEAVING = {
  title: 'Leave while this is being saved?',
  message: 'The scores may still be saved, but you will not see the result here.',
  confirmLabel: 'Leave',
  cancelLabel: 'Stay here',
} as const;
export const UNSURE_TITLE = 'We cannot tell yet what was saved';
export const UNSURE = 'Check the same file again: no score is saved twice.';

export const refusedFile = (file: string): string => `Nothing was saved from ${file}`;
const PROBLEMS: Readonly<Record<ImportFileProblem, string>> = {
  ...ANY_PROBLEM,
  'file.empty': 'It has no scores in it. Add a line for each person and lesson.',
  'file.columns': 'Its first line has to name email, lesson, score and reason, each once.',
  'file.lines': `It has more than ${number(GRADE_FILE_LIMITS.lines)} lines. Split it into smaller files.`,
};
const ANSWERS: Readonly<Record<string, string>> = {
  ...ANY_FILE,
  payload_too_large: TOO_BIG,
  not_found: 'This course is gone, or you cannot see it any more.',
  forbidden: 'You can no longer correct scores. Your roles may have changed.',
  conflict: 'Another change is being made right now. Wait a minute, then check the file again.',
};
const CHANGED_SINCE =
  'Something in this file was changed after the check. Check it again to see what it would do now.';

/** Why a file was not checked or saved, in words of our own. */
export function refusalText({ code, problems, line }: Refused): string {
  if (problems.includes(IMPORT_CHANGED_SINCE)) {
    return CHANGED_SINCE;
  }
  return problemText(PROBLEMS, { problems, line }) ?? known(ANSWERS, code) ?? UNKNOWN;
}
