import { z } from 'zod';

export const MAX_SET_QUESTIONS = 50;
export const MAX_QUESTION_TRIES = 10;
export const DEFAULT_PASS_PERCENT = 80;
/** As long as a category of the question bank. */
const MAX_CATEGORY = 60;

const PassPercent = z.int().min(1).max(100);
const Tries = z.int().min(1).max(MAX_QUESTION_TRIES).nullable();
const Count = z.int().min(1).max(MAX_SET_QUESTIONS);

interface Source {
  questionIds: readonly string[];
  category: string | null;
  count: number | null;
}

/** Either chosen questions, or a number of them from a category: never both, never none. */
const hasOneSource = ({ questionIds, category, count }: Source): boolean =>
  questionIds.length > 0
    ? category === null && count === null
    : category !== null && count !== null;

/** Questions of the bank as a lesson. Only an item can be one. */
export const QuestionSetInput = z
  .strictObject({
    kind: z.literal('questions'),
    /** In the order they are asked. Empty where they come from a category. */
    questionIds: z
      .array(z.guid().toLowerCase())
      .max(MAX_SET_QUESTIONS)
      .refine((ids) => new Set(ids).size === ids.length, 'A question is in it twice')
      .default([]),
    /** Each try has other questions of this category. */
    category: z.string().trim().min(1).max(MAX_CATEGORY).nullable().default(null),
    count: Count.nullable().default(null),
    /** The share of right answers that is enough. */
    passPercent: PassPercent.default(DEFAULT_PASS_PERCENT),
    /** Null for as many as someone needs. */
    tries: Tries.default(null),
    /** Whether the right answer is shown once a question was answered. */
    showAnswers: z.boolean().default(true),
  })
  .refine(hasOneSource, {
    path: ['questionIds'],
    message: 'Choose questions, or a category and how many of it',
  });

/** What the lesson is set to. Not what it asks: that comes one question at a time. */
export const QuestionSetContent = z.object({
  kind: z.literal('questions'),
  questionIds: z.array(z.guid()),
  category: z.string().nullable(),
  count: Count.nullable(),
  passPercent: PassPercent,
  tries: Tries,
  showAnswers: z.boolean(),
});
export type QuestionSetContent = z.infer<typeof QuestionSetContent>;
