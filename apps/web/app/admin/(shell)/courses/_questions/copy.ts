import type { QuestionKind } from '@open-lms/contracts';

export const QUESTIONS_COPY = {
  title: 'Question bank',
  library: 'Library',
  intro:
    'The questions of your company, with their right answers. Only people who can change courses see them here.',
  add: 'New question',
  search: 'Search questions',
  category: 'Category',
  anyCategory: 'All categories',
  show: 'Show',
  filters: 'Find a question',
  region: 'Questions',
  pages: 'Pages of questions',
  /** What the list holds, in the words for why it could not be loaded. */
  rows: 'questions',
  emptyTitle: 'No questions yet',
  emptyBody: 'Write a question once, and it is here for every course.',
  noMatchTitle: 'Nothing matches',
  noMatchBody: 'Try another word or category.',
  noneArchivedTitle: 'Nothing is archived',
  noneArchivedBody: 'What you archive is kept here, and you can restore it.',
  clear: 'Clear search and filters',
  back: 'Back to the questions',
  firstPage: 'Go to the first page',
  recovered: 'That page link no longer works, so this is the first page.',
  refusedSearch:
    'That search could not be run, so everything is shown. A search can be up to 100 characters.',
  loading: 'Loading questions.',
  edit: 'Edit',
  copy: 'Copy',
  archive: 'Archive',
  restore: 'Restore',
} as const;

export const KIND_LABEL: Readonly<Record<QuestionKind, string>> = {
  single: 'One right answer',
  multiple: 'Several right answers',
  true_false: 'True or false',
  text: 'Short text',
};

export const FORM_COPY = {
  newTitle: 'New question',
  editTitle: 'Edit question',
  kind: 'How it is answered',
  text: 'Question',
  textExample: 'For example, who do you call first?',
  answers: 'Answers',
  tickOne: 'Tick the right answer.',
  tickSeveral: 'Tick every right answer.',
  addAnswer: 'Add answer',
  truth: 'Right answer',
  yes: 'True',
  no: 'False',
  accepted: 'Accepted answers',
  acceptedHint: 'One on each line. Capital letters do not matter.',
  acceptedExample: 'For example, site lead',
  explanation: 'Explanation',
  explanationHint: 'Optional. Learners can read it after they answer.',
  explanationExample: 'Why is this the right answer?',
  category: 'Category',
  categoryHint: 'Optional.',
  categoryExample: 'For example, Safety',
  save: 'Save',
  saving: 'Saving…',
  cancel: 'Cancel',
} as const;

export const ERRORS = {
  text: 'Write the question.',
  options: 'Give at least two different answers, and tick what is right.',
  truth: 'Choose what is right.',
  accepted: 'Give 1 to 10 different answers, one on each line.',
} as const;

export const answerLabel = (index: number): string => `Answer ${index + 1}`;
export const rightLabel = (index: number): string => `Answer ${index + 1} is right`;
export const removeLabel = (index: number): string => `Remove answer ${index + 1}`;
export const actionsFor = (text: string): string => `Actions for ${text}`;
export const countText = (count: number): string =>
  count === 1 ? '1 question' : `${count.toLocaleString('en-US')} questions`;

export const SAID = {
  added: 'The question is in the bank.',
  saved: 'The question is saved.',
  archived: 'The question is archived. You can restore it from the archived questions.',
  restored: 'The question is back in the bank.',
} as const;

export const CHANGED_ELSEWHERE =
  'Someone else changed this question, so nothing was saved. Copy what you typed, then close this window and open the question again.';
export const GONE = 'This question is not there any more. Reload the page.';
export const INVALID = 'Check the question and its answers.';
