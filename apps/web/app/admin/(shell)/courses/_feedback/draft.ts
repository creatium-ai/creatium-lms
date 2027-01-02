import {
  MAX_SURVEY_OPTIONS,
  MAX_SURVEY_OPTION_LENGTH,
  MIN_SURVEY_OPTIONS,
  type CourseSurvey,
  type SaveSurveyBody,
  type SurveyQuestion,
  type SurveyQuestionKind,
} from '@open-lms/contracts';
import { FEEDBACK_COPY, FIELD_ERRORS } from './copy';
import { rewritten, savedOptions, textsOf, writtenOf, type WrittenOptions } from './options';

/** One question as it stands in the form. */
export interface DraftQuestion extends WrittenOptions {
  /** Its place in the list of the page: the id of a saved one, else a number of its own. */
  key: string;
  /** What is saved. Left out for a new one. */
  saved?: SurveyQuestion;
  kind: SurveyQuestionKind;
  text: string;
}

export interface Draft {
  enabled: boolean;
  withNames: boolean;
  questions: DraftQuestion[];
}

export interface QuestionErrors {
  text?: string;
  options?: string;
}

export const newQuestion = (key: string, text = ''): DraftQuestion => ({
  key,
  kind: text === '' ? 'text' : 'stars',
  text,
  ...writtenOf([]),
});

/** What the form changes of a question. The ids of its options follow from the text. */
export type QuestionEdit = Partial<Pick<DraftQuestion, 'kind' | 'text' | 'options'>>;

export const edited = (question: DraftQuestion, edit: QuestionEdit): DraftQuestion => ({
  ...question,
  ...edit,
  ...(edit.options === undefined ? {} : rewritten(question, edit.options)),
});

const draftQuestion = (saved: SurveyQuestion): DraftQuestion => ({
  key: saved.id,
  saved,
  kind: saved.kind,
  text: saved.text,
  ...writtenOf(saved.options),
});

export const draftOf = ({ enabled, withNames, questions }: CourseSurvey): Draft => ({
  enabled,
  withNames,
  questions: questions.map(draftQuestion),
});

/** Switched on for the first time there is a question already, so saving is all that is left. */
export const switched = (draft: Draft, enabled: boolean): Draft => ({
  ...draft,
  enabled,
  questions:
    enabled && draft.questions.length === 0
      ? [newQuestion('first', FEEDBACK_COPY.first)]
      : draft.questions,
});

function optionsError(lines: readonly string[]): string | undefined {
  if (lines.length < MIN_SURVEY_OPTIONS) {
    return FIELD_ERRORS.few;
  }
  if (lines.length > MAX_SURVEY_OPTIONS) {
    return FIELD_ERRORS.many;
  }
  if (lines.some((line) => line.length > MAX_SURVEY_OPTION_LENGTH)) {
    return FIELD_ERRORS.long;
  }
  const unique = new Set(lines.map((line) => line.toLowerCase()));
  return unique.size === lines.length ? undefined : FIELD_ERRORS.same;
}

/** What has to be put right before it can be saved. Empty when nothing has. */
export function errorsOf({ kind, text, options }: DraftQuestion): QuestionErrors {
  const words = text.trim() === '' ? FIELD_ERRORS.question : undefined;
  const choice = kind === 'choice' ? optionsError(textsOf(options)) : undefined;
  return { ...(words && { text: words }), ...(choice && { options: choice }) };
}

const savedOf = ({ saved, kind, text, ...written }: DraftQuestion) => ({
  ...(saved && { id: saved.id }),
  kind,
  text: text.trim(),
  options: kind === 'choice' ? savedOptions(written, saved?.options) : [],
});

/** A half-written one is as it is saved, and left out when it is new. */
function finished(question: DraftQuestion): DraftQuestion[] {
  if (Object.keys(errorsOf(question)).length === 0) {
    return [question];
  }
  return question.saved ? [draftQuestion(question.saved)] : [];
}

/** Switched off, a half-written question is no reason to wait, and the others are kept. */
export const bodyOf = ({ enabled, withNames, questions }: Draft) =>
  ({
    enabled,
    withNames,
    questions: (enabled ? questions : questions.flatMap(finished)).map(savedOf),
  }) satisfies SaveSurveyBody;

/**
 * Answers without names wait for their group, and only as long as the questions stay the same. Some
 * may still wait after names or feedback were switched. The page is not told: a first waiting
 * answer would say who just wrote one.
 */
export const dropsWaiting = (draft: Draft, survey: CourseSurvey): boolean =>
  survey.questions.length > 0 &&
  JSON.stringify(bodyOf(draft).questions) !== JSON.stringify(bodyOf(draftOf(survey)).questions);

/** While feedback is on there is always something to ask, so the last question stays. */
export const canRemove = ({ enabled, questions }: Draft): boolean =>
  !enabled || questions.length > 1;

export const without = (draft: Draft, key: string): Draft =>
  canRemove(draft)
    ? { ...draft, questions: draft.questions.filter((one) => one.key !== key) }
    : draft;

export const isSame = (one: Draft, other: Draft): boolean =>
  JSON.stringify(one) === JSON.stringify(other);
