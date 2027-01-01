import { SURVEY_GROUP } from '@open-lms/contracts';

export const POLL_COPY = {
  several: 'You can pick several.',
  send: 'Send answer',
  thanks: 'Thank you. Your answer is saved.',
  yours: 'Your answer',
  change: 'Change answer',
  keep: 'Keep my answer',
  tooFew: 'Results show once enough people have answered.',
  together: `New answers are added in groups of ${SURVEY_GROUP}. A changed answer is added with the next group.`,
  inPreview: 'Learners see here how everyone answered.',
} as const;

/** Said before anything is sent, so the learner knows who can tell whose answer it is. */
export const whoSees = (withNames: boolean): string =>
  withNames
    ? 'Your trainers can see what you pick, with your name.'
    : 'Your answer is anonymous. Trainers see only how many people picked each one.';

export type Trouble = 'nothing' | 'changed' | 'failed';

export const TROUBLE: Readonly<Record<Trouble, string>> = {
  nothing: 'Pick an answer first.',
  changed: 'This poll was changed, so nothing was sent. Look at it again, then send your answer.',
  failed: 'Not sent. Try again.',
};

export const answeredText = (people: number): string =>
  people === 1 ? '1 person answered.' : `${people} people answered.`;
