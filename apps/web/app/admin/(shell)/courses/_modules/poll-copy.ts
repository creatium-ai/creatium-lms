import type { PollShown } from '@open-lms/contracts';

export const POLL_COPY = {
  question: 'Question',
  questionExample: 'What would help you most?',
  answers: 'Answers',
  answer: (place: number): string => `Answer ${place}`,
  answerExample: 'One answer',
  addAnswer: 'Add answer',
  remove: (place: number): string => `Remove answer ${place}`,
  fixed:
    'People have answered, so these answers and the choice about names stay. You can add more answers.',
  nameExample: 'Left empty, it is the question',
  many: 'People may pick several',
  results: 'Show results',
  withNames: 'Names are shown to trainers',
  named: 'Learners are told that trainers see who picked what.',
  anonymous: 'Trainers see only how many people picked each one. Learners are told so.',
  optional: 'Optional',
} as const;

export const SHOWN_COPY: Readonly<Record<PollShown, string>> = {
  after_answer: 'After answering',
  never: 'Never',
};

export const POLL_ERRORS = {
  question: 'Write the question.',
  title: 'Give a name of up to 200 characters.',
  empty: 'Write this answer.',
  twice: 'This answer is there already.',
} as const;
