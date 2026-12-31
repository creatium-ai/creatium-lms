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

/** An answer still fits the wording and, for a choice, the label the learner selected. */
function stillAsked(was: SurveyQuestion, now: SurveyQuestion, value: string): boolean {
  if (now.kind !== was.kind || now.text !== was.text) {
    return false;
  }
  if (now.kind !== 'choice') {
    return true;
  }
  const before = was.options.find(({ id }) => id === value);
  return !!before && now.options.some(({ id, text }) => id === value && text === before.text);
}

export function answersStillAsked(before: Asked | null, after: Asked | null, given: Given): Given {
  const kept = after?.questions.flatMap((now) => {
    const was = before?.questions.find(({ id }) => id === now.id);
    const value = given[now.id];
    return was && value !== undefined && stillAsked(was, now, value) ? [[now.id, value]] : [];
  });
  return Object.fromEntries(kept ?? []);
}
