import type { HandInWay, ReviewAnswerKind } from '@open-lms/contracts';

export const ASSIGNMENT_COPY = {
  title: 'Title',
  titleExample: 'What learners see',
  instructions: 'Instructions',
  instructionsExample: 'What to do, and what a good answer has',
  ways: 'Learners hand in',
  files: 'Learners can add files',
  optional: 'Optional',
  review: 'A trainer reviews each answer. The lesson is done when it is accepted.',
  who: 'Who reviews it',
  trainer: 'A trainer',
  learners: 'Other learners',
  byLearners:
    'Nobody sees names. The lesson is done when the work has its reviews and the learner gave theirs. A trainer sees all of it and can always decide.',
  reviews: 'Reviews each person gives and gets',
  questions: 'Questions for the review',
  question: (place: number): string => `Question ${place}`,
  questionExample: 'What is good about it?',
  kind: (place: number): string => `How question ${place} is answered`,
  addQuestion: 'Add question',
  remove: (place: number): string => `Remove question ${place}`,
  begun: 'Learners have begun to review, so this stays as it is.',
} as const;

export const WAY_LABEL: Readonly<Record<HandInWay, string>> = {
  text: 'Text',
  link: 'A link',
};

export const ANSWER_LABEL: Readonly<Record<ReviewAnswerKind, string>> = {
  words: 'A few words',
  points: '1 to 5 points',
};

export const ASSIGNMENT_ERRORS = {
  question: 'Write this question.',
  twice: 'This question is there already.',
  title: 'Give a title of up to 200 characters.',
  instructions: 'Say what learners have to do.',
  accepts: 'Choose at least one.',
} as const;
