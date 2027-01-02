import type { MyQuestions, TryResult } from '@open-lms/contracts';

export const QUESTIONS_COPY = {
  loading: 'Loading the questions',
  start: 'Start',
  starting: 'Starting',
  answer: 'Answer',
  sending: 'Checking',
  next: 'Next question',
  result: 'See result',
  again: 'Try again',
  severalHint: 'Choose all that are right.',
  typed: 'Your answer',
  typedExample: 'Write a short answer',
  right: 'Right',
  wrong: 'Not right',
  rightAnswer: 'Right answer',
  yourAnswer: 'Your answer',
  passed: 'You passed',
  notPassed: 'Not passed yet',
  noTries: 'You have no tries left.',
  done: 'This lesson is done.',
} as const;

export type Trouble = 'nothing' | 'changed' | 'failed';

export const TROUBLE: Readonly<Record<Trouble, string>> = {
  nothing: 'Give an answer first.',
  changed: 'This lesson moved on in the meantime. Here is where you are now.',
  failed: 'That did not go through. Try again.',
};

export const UNREAD = 'The questions could not be loaded.';

const counted = (count: number, one: string, more: string): string =>
  `${count} ${count === 1 ? one : more}`;

export const countText = (count: number): string => counted(count, 'question', 'questions');

/** What to know before the first question. */
export function aboutText({ passPercent, tries, triesUsed }: MyQuestions): string {
  const pass = `${passPercent}% right is enough.`;
  if (tries === null) {
    return pass;
  }
  const left = Math.max(0, tries - triesUsed);
  return `${pass} You have ${counted(left, 'try', 'tries')}${triesUsed > 0 ? ' left' : ''}.`;
}

export const placeText = (place: number, total: number): string => `Question ${place} of ${total}`;

export const resultText = ({ right, total, score }: TryResult): string =>
  `${right} of ${total} right, ${score}%.`;
