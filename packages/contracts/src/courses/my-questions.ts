import { z } from 'zod';
import { MAX_QUESTION_OPTION_LENGTH, MAX_QUESTION_OPTIONS, QuestionKind } from '../questions.js';
import { AttemptParams } from './attempt.js';
import { MAX_SET_QUESTIONS, QuestionSetContent } from './question-set.js';

const Percent = z.int().min(0).max(100);

/** A question as it is asked. What is right is not in it. */
export const AskedQuestion = z.object({
  kind: QuestionKind,
  text: z.string(),
  /** Empty for a short text. */
  options: z.array(z.object({ id: z.guid(), text: z.string() })),
});
export type AskedQuestion = z.infer<typeof AskedQuestion>;

/** The try that runs, with the one question that is next. */
export const RunningTry = z.object({
  tryId: z.guid(),
  /** Of the question that is next, from 1. */
  place: z.int().min(1).max(MAX_SET_QUESTIONS),
  total: z.int().min(1).max(MAX_SET_QUESTIONS),
  question: AskedQuestion,
});
export type RunningTry = z.infer<typeof RunningTry>;

export const TryResult = z.object({
  /** The share of right answers, from 0 to 100. It changes no skill level. */
  score: Percent,
  right: z.int().min(0),
  total: z.int().min(1),
  passed: z.boolean(),
});
export type TryResult = z.infer<typeof TryResult>;

/** How far the caller is with one lesson of questions. */
export const MyQuestions = QuestionSetContent.pick({ passPercent: true, tries: true }).extend({
  /** How many questions a try has, as the lesson is set. */
  count: z.int().min(1).max(MAX_SET_QUESTIONS),
  triesUsed: z.int().min(0),
  running: RunningTry.nullable(),
  /** The try that was finished last. */
  last: TryResult.nullable(),
  /** No try runs, the lesson is not passed yet, and a try is left. */
  canBegin: z.boolean(),
});
export type MyQuestions = z.infer<typeof MyQuestions>;

export const QuestionTryParams = AttemptParams.extend({ tryId: z.guid() });
export type QuestionTryParams = z.infer<typeof QuestionTryParams>;

/** What someone chose, or typed for a short text. */
export const GivenAnswer = z.union([
  z.strictObject({ optionIds: z.array(z.guid().toLowerCase()).min(1).max(MAX_QUESTION_OPTIONS) }),
  z.strictObject({ text: z.string().trim().min(1).max(MAX_QUESTION_OPTION_LENGTH) }),
]);
export type GivenAnswer = z.infer<typeof GivenAnswer>;

/** `place` is that of the question on the screen. Sent again, the same answer counts once. */
export const AnswerQuestionBody = z.strictObject({
  place: z.int().min(1).max(MAX_SET_QUESTIONS),
  answer: GivenAnswer,
});
export type AnswerQuestionBody = z.infer<typeof AnswerQuestionBody>;

/** What is said of a question that was answered. */
export const AnswerShown = z.object({
  right: z.boolean(),
  rightOptionIds: z.array(z.guid()),
  /** The accepted answers of a short text. */
  accepted: z.array(z.string()),
  explanation: z.string().nullable(),
});
export type AnswerShown = z.infer<typeof AnswerShown>;

export const AnswerQuestionResponse = MyQuestions.extend({
  /** Null where the lesson does not show what is right. */
  shown: AnswerShown.nullable(),
});
export type AnswerQuestionResponse = z.infer<typeof AnswerQuestionResponse>;
