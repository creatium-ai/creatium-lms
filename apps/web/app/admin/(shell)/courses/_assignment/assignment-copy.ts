import type { HandInWay } from '@open-lms/contracts';

export const ASSIGNMENT_COPY = {
  title: 'Title',
  titleExample: 'What learners see',
  instructions: 'Instructions',
  instructionsExample: 'What to do, and what a good answer has',
  ways: 'Learners hand in',
  files: 'Learners can add files',
  optional: 'Optional',
  review: 'A trainer reviews each answer. The lesson is done when it is accepted.',
} as const;

export const WAY_LABEL: Readonly<Record<HandInWay, string>> = {
  text: 'Text',
  link: 'A link',
};

export const ASSIGNMENT_ERRORS = {
  title: 'Give a title of up to 200 characters.',
  instructions: 'Say what learners have to do.',
  accepts: 'Choose at least one.',
} as const;
