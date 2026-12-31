export const SURVEY_COPY = {
  title: 'How was this course?',
  answer: 'Your answer',
  send: 'Send',
  skip: 'Skip',
  sent: 'Thank you.',
  skipped: 'Skipped.',
} as const;

/** Said before anything is sent, so the learner knows who can tell whose answers these are. */
export const whoSees = (withNames: boolean): string =>
  withNames
    ? 'Your answers are shown with your name.'
    : 'Your answers are shown without your name.';

export type Trouble = 'nothing' | 'changed' | 'failed';

export const TROUBLE: Readonly<Record<Trouble, string>> = {
  nothing: 'Answer a question first, or skip.',
  changed: 'The feedback form changed, so nothing was sent. Review it before sending again.',
  failed: 'Not sent. Try again.',
};

export const starsText = (stars: number): string => (stars === 1 ? '1 star' : `${stars} stars`);
