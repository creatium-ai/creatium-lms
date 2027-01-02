import type { QuestionSetContent } from '@open-lms/contracts';
import type { Failure } from '../_actions/outcome';

export const SET_COPY = {
  title: 'Title',
  titleExample: 'What learners see',
  source: 'Questions',
  chosen: 'Choose them',
  category: 'Take some of a category at random',
  search: 'Search the question bank',
  found: 'Questions of the bank',
  loading: 'Loading the questions.',
  none: 'Nothing found. Try another word.',
  empty: 'There are no questions yet. Write them in the library, under Question bank.',
  retry: 'Try again',
  notLoaded: 'Question',
  pickCategory: 'Category',
  categoryExample: 'Choose a category',
  count: 'How many',
  countExample: '10',
  countHint: 'Each try gets other questions.',
  passPercent: 'Right answers needed, in %',
  passExample: '80',
  tries: 'Tries',
  noLimit: 'No limit',
  showAnswers: 'Show the right answer after each question',
  optional: 'Optional',
} as const;

export const SET_ERRORS = {
  title: 'Give a title of up to 200 characters.',
  chosen: 'Choose at least one question.',
  category: 'Choose a category with at least one question.',
  count: 'Give a number from 1 to 50.',
  passPercent: 'Give a number from 1 to 100.',
} as const;

export const chosenText = (count: number): string =>
  count === 1 ? '1 question chosen' : `${count} questions chosen`;
export const moreText = (shown: number, total: number): string =>
  `${shown} of ${total} shown. Search to find the others.`;
export const inCategoryText = (count: number): string =>
  count === 1 ? '1 question in it now.' : `${count} questions in it now.`;
export const removeText = (question: string): string => `Take out: ${question}`;

/** Why the bank could not be searched. Nothing is saved by a search, so nothing is lost. */
export function findFailed({ kind }: Failure): string {
  switch (kind) {
    case 'signed_out':
      return 'Your session has ended. Reload the page to sign in again.';
    case 'forbidden':
      return 'You can no longer see the question bank. Your roles may have changed.';
    default:
      return 'The questions could not be loaded.';
  }
}

/** When the lesson is done, as a full thought. */
export const doneText = ({ passPercent }: Pick<QuestionSetContent, 'passPercent'>): string =>
  `Done when ${passPercent}% of the answers are right`;
