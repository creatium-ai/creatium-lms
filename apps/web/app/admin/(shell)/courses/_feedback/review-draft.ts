import type { CourseSurvey, SaveSurveyBody, SurveyQuestion } from '@open-lms/contracts';
import type { Draft, DraftQuestion } from './draft';

export const settingsOf = ({ enabled, withNames, questions }: CourseSurvey) => ({
  enabled,
  withNames,
  questions,
});

export function sameOptions(
  wanted: SaveSurveyBody['questions'][number]['options'],
  current: SurveyQuestion['options'],
): boolean {
  return (
    wanted.length === current.length &&
    wanted.every(({ id, text }, index) => {
      const option = current[index];
      return option !== undefined && option.text === text && (id === undefined || option.id === id);
    })
  );
}

function sameQuestion(wanted: SaveSurveyBody['questions'][number], current: SurveyQuestion) {
  return (
    (wanted.id === undefined || wanted.id === current.id) &&
    wanted.kind === current.kind &&
    wanted.text === current.text &&
    sameOptions(wanted.options, current.options)
  );
}

/** Exact saved content can settle a lost reply without issuing another write. */
export function matchesSavedSettings(wanted: SaveSurveyBody, current: CourseSurvey): boolean {
  return (
    wanted.enabled === current.enabled &&
    wanted.withNames === current.withNames &&
    wanted.questions.length === current.questions.length &&
    wanted.questions.every((question, index) => {
      const saved = current.questions[index];
      return saved !== undefined && sameQuestion(question, saved);
    })
  );
}

/** Keep the draft's text and order. A deleted question or option must get a new id if restored. */
function keepLiveIds(question: DraftQuestion, latest: readonly SurveyQuestion[]): DraftQuestion {
  const saved = question.saved;
  const current = latest.find(({ id }) => id === saved?.id);
  const live = new Set(current?.options.map(({ id }) => id));
  return {
    ...question,
    saved:
      current && saved
        ? { ...saved, options: saved.options.filter(({ id }) => live.has(id)) }
        : undefined,
    optionIds: question.optionIds.map((id) => (id !== null && live.has(id) ? id : null)),
  };
}

export const forReplacement = (draft: Draft, current: CourseSurvey): Draft => ({
  ...draft,
  questions: draft.questions.map((question) => keepLiveIds(question, current.questions)),
});
