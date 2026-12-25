import {
  MAX_SURVEY_OPTIONS,
  MAX_SURVEY_OPTION_LENGTH,
  MIN_SURVEY_OPTIONS,
  type CourseSurvey,
  type SaveSurveyBody,
  type SurveyOption,
  type SurveyQuestion,
  type SurveyQuestionKind,
} from '@open-lms/contracts';
import { FEEDBACK_COPY, FIELD_ERRORS } from './copy';

/** One question as it stands in the form. */
export interface DraftQuestion {
  /** Its place in the list of the page: the id of a saved one, else a number of its own. */
  key: string;
  /** What is saved. Left out for a new one. */
  saved?: SurveyQuestion;
  kind: SurveyQuestionKind;
  text: string;
  /** The options of a choice, one on each line. */
  options: string;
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
  options: '',
});

export const draftOf = ({ enabled, withNames, questions }: CourseSurvey): Draft => ({
  enabled,
  withNames,
  questions: questions.map((saved) => ({
    key: saved.id,
    saved,
    kind: saved.kind,
    text: saved.text,
    options: saved.options.map(({ text }) => text).join('\n'),
  })),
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

const linesOf = (options: string): string[] =>
  options
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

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
  const choice = kind === 'choice' ? optionsError(linesOf(options)) : undefined;
  return { ...(words && { text: words }), ...(choice && { options: choice }) };
}

/**
 * The options with the ids they had, so they keep their answers. A line that reads as before is
 * that option, wherever it stands now. With as many lines as before, a new one in the place of one
 * that is gone is the same option in other words.
 */
function optionsOf(options: string, saved: readonly SurveyOption[] = []) {
  const lines = linesOf(options);
  const kept = new Map(saved.map(({ id, text }) => [text, id]));
  const isReworded = lines.length === saved.length;
  return lines.map((text, index) => {
    const before = saved[index];
    const isGone = before !== undefined && !lines.includes(before.text);
    const id = kept.get(text) ?? (isReworded && isGone ? before.id : undefined);
    return id === undefined ? { text } : { id, text };
  });
}

const savedOf = ({ saved, kind, text, options }: DraftQuestion) => ({
  ...(saved && { id: saved.id }),
  kind,
  text: text.trim(),
  options: kind === 'choice' ? optionsOf(options, saved?.options) : [],
});

/** Switched off, the questions stay as they are saved: a half-written one is no reason to wait. */
export const bodyOf = ({ enabled, withNames, questions }: Draft, survey: CourseSurvey) =>
  ({
    enabled,
    withNames,
    questions: (enabled ? questions : draftOf(survey).questions).map(savedOf),
  }) satisfies SaveSurveyBody;

export const isSame = (one: Draft, other: Draft): boolean =>
  JSON.stringify(one) === JSON.stringify(other);
