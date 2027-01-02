import {
  MAX_SURVEY_OPTIONS,
  MAX_SURVEY_OPTION_LENGTH,
  MIN_SURVEY_OPTIONS,
  SURVEY_GROUP,
  type CourseSurvey,
  type SurveyQuestionKind,
} from '@open-lms/contracts';

export const FEEDBACK_COPY = {
  title: 'Feedback',
  /** On the course's page: the way to the questions, and why there is nothing to say yet. */
  change: 'Change',
  unread: 'This could not be read. Reload to try again.',
  off: 'Off',
  ask: 'Ask for feedback',
  askHint: 'Learners see this once, after they finish the course.',
  questions: 'Questions',
  questionExample: 'What would you change?',
  kind: 'Answer',
  options: 'Options',
  optionsHint: 'One on each line.',
  optionsExample: 'Too short\nJust right\nToo long',
  add: 'Add a question',
  /** Every answer keeps what its learner was told: a change is for later answers, both ways. */
  names: 'Show names with the answers',
  named:
    'Only for answers from now on. Learners are told. Names stand beside written answers, for people who can see learner progress.',
  unnamed: `Only for answers from now on. They appear without names, in groups of ${SURVEY_GROUP}.`,
  dropsWaiting: 'With other questions, answers without a name that are not shown yet are dropped.',
  save: 'Save',
  results: 'Answers',
  more: 'Show more',
  noTexts: 'Nothing written yet.',
  textsFailed: 'These could not be read. Try again.',
  first: 'How useful was this course?',
} as const;

export const REVIEW_COPY = {
  changed:
    'The saved settings are not the ones you started from. Review them before replacing them.',
  unread: 'The saved settings could not be read. Your edits are still here.',
  check: 'Check saved settings',
  review: 'Review saved settings',
  replace: 'Replace saved settings',
  matched: 'Saved settings match your edits.',
  replacing: 'Replacing them saves your draft.',
  changes: 'What changes',
  none: 'Nothing. Your draft is the same.',
  now: 'Saved now',
} as const;

export const CHANGE_COPY = {
  on: 'Feedback is switched on',
  off: 'Feedback is switched off',
  named: 'Names are shown with new answers',
  unnamed: 'Names are hidden on new answers',
  order: 'The questions are in another order',
  dropped: 'Answers without a name that are not shown yet are dropped',
  added: (text: string): string => `New question: ${text || 'not written yet'}`,
  removed: (text: string): string => `Question removed: ${text}`,
  reworded: (from: string, to: string): string =>
    `Question changed: “${from}” to “${to || 'not written yet'}”`,
  answer: (text: string): string => `Other ways to answer: ${text}`,
} as const;

export const KIND_COPY: Readonly<Record<SurveyQuestionKind, string>> = {
  stars: 'Stars, 1 to 5',
  choice: 'One choice',
  text: 'Short text',
};

export const MISSING = {
  title: 'This course is not here',
  body: 'It may have been deleted, or the link may be mistyped.',
  back: 'Back to courses',
} as const;

export const FIELD_ERRORS = {
  question: 'Write a question.',
  few: `Write at least ${MIN_SURVEY_OPTIONS} options.`,
  many: `Keep it to ${MAX_SURVEY_OPTIONS} options.`,
  long: `Keep each option to ${MAX_SURVEY_OPTION_LENGTH} characters.`,
  same: 'Two options are the same.',
} as const;

export const REMOVE_COPY = {
  title: 'Remove this question?',
  confirm: 'Remove',
  body: (answered: number): string =>
    `Its ${answersText(answered)} will no longer be shown once you save.`,
};

export const numbered = (index: number): string => `Question ${index + 1}`;

export function answersText(count: number): string {
  return count === 1 ? '1 answer' : `${count} answers`;
}

const questionsText = (count: number): string =>
  count === 1 ? '1 question' : `${count} questions`;

/** One line on what is asked, such as "4 questions, no names". */
export const askedText = ({ enabled, questions, withNames }: CourseSurvey): string =>
  enabled
    ? `${questionsText(questions.length)}, ${withNames ? 'with names' : 'no names'}`
    : FEEDBACK_COPY.off;

/** An average as people say it: one decimal, and none where it is a whole number. */
export const averageText = (average: number): string => `${Number(average.toFixed(1))} of 5`;
