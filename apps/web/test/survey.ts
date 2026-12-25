import type { CourseSurvey, SurveyQuestion } from '@open-lms/contracts';

const id = (last: string): string => `5e5e5e5e-0000-4000-8000-0000000000${last}`;

export const STARS: SurveyQuestion = {
  id: id('01'),
  kind: 'stars',
  text: 'How useful was this course?',
  options: [],
};
export const CHOICE: SurveyQuestion = {
  id: id('02'),
  kind: 'choice',
  text: 'How was the pace?',
  options: [
    { id: id('21'), text: 'Too slow' },
    { id: id('22'), text: 'Just right' },
  ],
};
export const WORDS: SurveyQuestion = {
  id: id('03'),
  kind: 'text',
  text: 'What would you change?',
  options: [],
};

/** A course that asks all three kinds of question, and has no answers yet. */
export const aSurvey = (changes: Partial<CourseSurvey> = {}): CourseSurvey => ({
  enabled: true,
  withNames: false,
  questions: [STARS, CHOICE, WORDS],
  answers: 0,
  results: [],
  ...changes,
});

export const answered = (): CourseSurvey =>
  aSurvey({
    answers: 12,
    results: [
      { questionId: STARS.id, answered: 12, average: 4.25, counts: [{ value: '4', count: 12 }] },
      {
        questionId: CHOICE.id,
        answered: 11,
        average: null,
        counts: [{ value: CHOICE.options[1]!.id, count: 11 }],
      },
      { questionId: WORDS.id, answered: 2, average: null, counts: [] },
    ],
  });
