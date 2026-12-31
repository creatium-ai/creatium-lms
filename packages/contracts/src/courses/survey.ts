import { z } from 'zod';
import { CourseParams, manyLines, NO_CONTROL, oneLine } from './course.js';
import { PageQuery, pageOf } from './paging.js';

export const MAX_SURVEY_QUESTIONS = 5;
export const MAX_SURVEY_QUESTION_LENGTH = 200;
export const MIN_SURVEY_OPTIONS = 2;
export const MAX_SURVEY_OPTIONS = 6;
export const MAX_SURVEY_OPTION_LENGTH = 80;
export const MAX_SURVEY_TEXT_LENGTH = 500;
export const MAX_STARS = 5;
/** Without names, answers show up in groups of this many, so nobody can tell whose is the latest. */
export const SURVEY_GROUP = 3;

export const SurveyQuestionKind = z.enum(['stars', 'choice', 'text']);
export type SurveyQuestionKind = z.infer<typeof SurveyQuestionKind>;

const line = (max: number) => z.string().trim().min(1).max(max).refine(oneLine, NO_CONTROL);
const areUnique = (values: readonly (string | undefined)[]): boolean => {
  const given = values.filter((value) => value !== undefined).map((value) => value.toLowerCase());
  return new Set(given).size === given.length;
};

export const SurveyOption = z.object({ id: z.guid(), text: z.string() });
export type SurveyOption = z.infer<typeof SurveyOption>;

/** `options` is empty unless the kind is `choice`. */
export const SurveyQuestion = z.object({
  id: z.guid(),
  kind: SurveyQuestionKind,
  text: z.string(),
  options: z.array(SurveyOption),
});
export type SurveyQuestion = z.infer<typeof SurveyQuestion>;

const SavedOption = z.strictObject({
  id: z.guid().optional(),
  text: line(MAX_SURVEY_OPTION_LENGTH),
});

/** With `id`, a question or option the survey has, which keeps its answers; without, a new one. */
export const SavedSurveyQuestion = z
  .strictObject({
    id: z.guid().optional(),
    kind: SurveyQuestionKind,
    text: line(MAX_SURVEY_QUESTION_LENGTH),
    options: z.array(SavedOption).max(MAX_SURVEY_OPTIONS).default([]),
  })
  .refine(
    ({ kind, options }) =>
      kind === 'choice' ? options.length >= MIN_SURVEY_OPTIONS : options.length === 0,
    { path: ['options'], message: 'A choice has 2 to 6 options, and no other question has any' },
  )
  .refine(({ options }) => areUnique(options.map(({ text }) => text)), {
    path: ['options'],
    message: 'Two options are the same',
  })
  .refine(({ options }) => areUnique(options.map(({ id }) => id)), {
    path: ['options'],
    message: 'An option is named twice',
  });
export type SavedSurveyQuestion = z.infer<typeof SavedSurveyQuestion>;

const SurveySeen = z.strictObject({
  enabled: z.boolean(),
  withNames: z.boolean(),
  questions: z
    .array(
      SurveyQuestion.extend({
        text: z.string().max(MAX_SURVEY_QUESTION_LENGTH),
        options: z
          .array(SurveyOption.extend({ text: z.string().max(MAX_SURVEY_OPTION_LENGTH) }))
          .max(MAX_SURVEY_OPTIONS),
      }),
    )
    .max(MAX_SURVEY_QUESTIONS),
});

export const SaveSurveyBody = z
  .strictObject({
    enabled: z.boolean(),
    /** Whether answers from now on are kept with the learner's name. The learner is told. */
    withNames: z.boolean(),
    questions: z.array(SavedSurveyQuestion).max(MAX_SURVEY_QUESTIONS),
    /** The saved settings the editor opened. Absent for older clients. */
    was: SurveySeen.optional(),
  })
  .refine(({ enabled, questions }) => !enabled || questions.length > 0, {
    path: ['questions'],
    message: 'Asking for feedback needs a question',
  })
  .refine(({ questions }) => areUnique(questions.map(({ id }) => id)), {
    path: ['questions'],
    message: 'A question is named twice',
  });
export type SaveSurveyBody = z.infer<typeof SaveSurveyBody>;

/** `value` is the number of stars, or the id of the option. Only what someone chose is here. */
export const SurveyCount = z.object({ value: z.string(), count: z.int().min(1) });
export type SurveyCount = z.infer<typeof SurveyCount>;

export const SurveyResult = z.object({
  questionId: z.guid(),
  answered: z.int().min(0),
  /** Only for stars that someone gave. */
  average: z.number().min(1).max(MAX_STARS).nullable(),
  /** Empty for a text. */
  counts: z.array(SurveyCount),
});
export type SurveyResult = z.infer<typeof SurveyResult>;

/** The survey after a course, and what came of it so far. A course nobody set one up for has none on. */
export const CourseSurvey = z.object({
  enabled: z.boolean(),
  withNames: z.boolean(),
  questions: z.array(SurveyQuestion),
  /** How many people's answers are shown. Those that wait for their group are not counted. */
  answers: z.int().min(0),
  results: z.array(SurveyResult),
});
export type CourseSurvey = z.infer<typeof CourseSurvey>;

export const SurveyTextsParams = CourseParams.extend({ questionId: z.guid() });
export type SurveyTextsParams = z.infer<typeof SurveyTextsParams>;
export const SurveyTextsQuery = PageQuery;
export type SurveyTextsQuery = z.infer<typeof SurveyTextsQuery>;

/** `by` is there for an answer given with a name, and a caller who may read who learned what. */
export const SurveyText = z.object({
  text: z.string(),
  by: z.object({ id: z.guid(), name: z.string(), at: z.iso.datetime() }).optional(),
});
export type SurveyText = z.infer<typeof SurveyText>;

/** In no order: a list by time would say who wrote the newest one. */
export const SurveyTexts = pageOf(SurveyText);
export type SurveyTexts = z.infer<typeof SurveyTexts>;

const SurveyReview = z.string().regex(/^[0-9a-f]{64}$/);

/** What a learner is asked after finishing. Null while there is nothing to ask. */
export const MySurvey = z.object({
  survey: z
    .object({
      withNames: z.boolean(),
      questions: z.array(SurveyQuestion),
      review: SurveyReview.optional(),
    })
    .nullable(),
});
export type MySurvey = z.infer<typeof MySurvey>;

const questionId = z.guid();
export const SurveyAnswer = z.union([
  z.strictObject({ questionId, stars: z.int().min(1).max(MAX_STARS) }),
  z.strictObject({ questionId, optionId: z.guid() }),
  z.strictObject({
    questionId,
    text: z.string().trim().min(1).max(MAX_SURVEY_TEXT_LENGTH).refine(manyLines, NO_CONTROL),
  }),
]);
export type SurveyAnswer = z.infer<typeof SurveyAnswer>;

export const AnswerSurveyBody = z.strictObject({
  /** What the learner was told. When it is no longer so, nothing is kept. */
  withNames: z.boolean(),
  /** Identifies the wording and choices the learner was shown. */
  review: SurveyReview.optional(),
  answers: z
    .array(SurveyAnswer)
    .min(1)
    .max(MAX_SURVEY_QUESTIONS)
    .refine((answers) => areUnique(answers.map((answer) => answer.questionId)), {
      message: 'A question is answered twice',
    }),
});
export type AnswerSurveyBody = z.infer<typeof AnswerSurveyBody>;
