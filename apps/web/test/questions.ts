import type { Question } from '@open-lms/contracts';

export const QUESTION_ID = '44444444-4444-4444-8444-444444444401';
const CREATED = '2026-12-02T10:00:00.000Z';

/** A question with one right answer, changed by what a test passes. */
export const aQuestion = (changes: Partial<Question> = {}): Question => ({
  id: QUESTION_ID,
  kind: 'single',
  text: 'Who do you call first?',
  options: [
    { id: '44444444-4444-4444-8444-444444444411', text: 'The site lead', right: true },
    { id: '44444444-4444-4444-8444-444444444412', text: 'The press', right: false },
  ],
  accepted: [],
  explanation: null,
  category: 'Safety',
  archivedAt: null,
  createdAt: CREATED,
  updatedAt: CREATED,
  ...changes,
});
