import type { PollContent, PollResults } from '@open-lms/contracts';

const optionId = (place: number): string => `77777777-7777-4777-8777-77777777770${place}`;
export const CALLS = { id: optionId(1), text: 'Practice calls' };
export const LIST = { id: optionId(2), text: 'A checklist' };

export const aPoll = (changes: Partial<PollContent> = {}): PollContent => ({
  kind: 'poll',
  question: 'What would help you most?',
  options: [CALLS, LIST],
  many: false,
  showResults: 'after_answer',
  withNames: false,
  ...changes,
});

export const resultsOf = (calls: number, list: number, answered = calls + list): PollResults => ({
  answered,
  counts: [
    { optionId: CALLS.id, count: calls },
    { optionId: LIST.id, count: list },
  ],
});
