import type { MySurvey, SurveyAnswer, SurveyQuestion } from '@open-lms/contracts';

export type Asked = NonNullable<MySurvey['survey']>;
/** What was chosen or written so far, by question: the number of stars, an option, or words. */
export type Given = Readonly<Record<string, string>>;

function answerTo({ id: questionId, kind, options }: SurveyQuestion, value: string) {
  if (kind === 'stars') {
    return { questionId, stars: Number(value) };
  }
  if (kind === 'text') {
    return { questionId, text: value };
  }
  return options.some(({ id }) => id === value) ? { questionId, optionId: value } : null;
}

/** Only what was answered. Something about a question or option that is gone is left out. */
export const answersOf = ({ questions }: Asked, given: Given): SurveyAnswer[] =>
  questions.flatMap((question) => {
    const value = given[question.id]?.trim() ?? '';
    const answer = value === '' ? null : answerTo(question, value);
    return answer === null ? [] : [answer];
  });
