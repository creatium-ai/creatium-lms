import { z } from 'zod';
import { Category, manyLines, NO_CONTROL, oneLine } from './courses/course.js';
import { pageOf } from './courses/paging.js';
import { MAX_SET_QUESTIONS } from './courses/question-set.js';
import { LibraryListQuery } from './library.js';

export const MAX_QUESTION_TEXT = 500;
export const MIN_QUESTION_OPTIONS = 2;
export const MAX_QUESTION_OPTIONS = 8;
export const MAX_QUESTION_OPTION_LENGTH = 200;
export const MAX_ACCEPTED_ANSWERS = 10;
export const MAX_EXPLANATION_LENGTH = 1000;
/** The list names this many categories, which is more than anyone reads in a menu. */
export const MAX_QUESTION_CATEGORIES = 200;

/** One right answer, several, true or false, or a short text that someone types. */
export const QUESTION_KINDS = ['single', 'multiple', 'true_false', 'text'] as const;
export const QuestionKind = z.enum(QUESTION_KINDS);
export type QuestionKind = z.infer<typeof QuestionKind>;

/** Two answers that differ only in case or spaces are one: nobody could tell them apart. */
export const sameAnswer = (text: string): string =>
  text.normalize('NFKC').trim().replace(/\s+/gu, ' ').toLowerCase();
const areUnique = (values: readonly string[]): boolean => new Set(values).size === values.length;

const line = z.string().trim().min(1).max(MAX_QUESTION_OPTION_LENGTH).refine(oneLine, NO_CONTROL);

export const QuestionOption = z.object({ id: z.guid(), text: z.string(), right: z.boolean() });
export type QuestionOption = z.infer<typeof QuestionOption>;

const SavedOption = z.strictObject({
  /** The id of an option that stays. Left out for a new one. */
  id: z.guid().optional(),
  text: line,
  right: z.boolean(),
});

const inputShape = {
  kind: QuestionKind,
  text: z.string().trim().min(1).max(MAX_QUESTION_TEXT).refine(manyLines, NO_CONTROL),
  /** Empty for a short text. True or false has two. */
  options: z.array(SavedOption).max(MAX_QUESTION_OPTIONS).default([]),
  /** What counts as right for a short text, in any case. Empty for the other kinds. */
  accepted: z.array(line).max(MAX_ACCEPTED_ANSWERS).default([]),
  /** Shown to a learner after the answer. */
  explanation: z
    .string()
    .trim()
    .max(MAX_EXPLANATION_LENGTH)
    .refine(manyLines, NO_CONTROL)
    .nullable()
    .default(null),
  category: Category.nullable().default(null),
};
interface Answers {
  kind: QuestionKind;
  options: readonly { id?: string | undefined; text: string; right: boolean }[];
  accepted: readonly string[];
}

function hasItsOptions({ kind, options }: Answers): boolean {
  if (kind === 'text') {
    return options.length === 0;
  }
  return kind === 'true_false' ? options.length === 2 : options.length >= MIN_QUESTION_OPTIONS;
}

function hasItsRight({ kind, options }: Answers): boolean {
  const right = options.filter((option) => option.right).length;
  return kind === 'text' || (kind === 'multiple' ? right > 0 : right === 1);
}

const RULES: readonly [(values: Answers) => boolean, path: keyof Answers, message: string][] = [
  [hasItsOptions, 'options', 'This kind of question has another number of options'],
  [hasItsRight, 'options', 'Mark the right answer: one, or at least one where several can be'],
  [
    ({ options }) => areUnique(options.map(({ text }) => sameAnswer(text))),
    'options',
    'Two options are the same',
  ],
  [
    ({ options }) => areUnique(options.flatMap(({ id }) => (id ? [id.toLowerCase()] : []))),
    'options',
    'An option is named twice',
  ],
  [
    ({ kind, accepted }) => (kind === 'text') === accepted.length > 0,
    'accepted',
    'A short text has at least one accepted answer, and no other question has any',
  ],
  [
    ({ accepted }) => areUnique(accepted.map(sameAnswer)),
    'accepted',
    'Two accepted answers are the same',
  ],
];

function check(values: Answers, context: z.RefinementCtx): void {
  const broken = RULES.find(([holds]) => !holds(values));
  if (broken) {
    context.addIssue({ code: 'custom', path: [broken[1]], message: broken[2] });
  }
}

export const AddQuestionBody = z
  .strictObject({
    ...inputShape,
    /** Made by the page for one question. Sent again, nothing is added twice. */
    key: z.guid().toLowerCase().optional(),
  })
  .superRefine(check);
export type AddQuestionBody = z.infer<typeof AddQuestionBody>;

/** The whole question, as it is to be from now on. */
export const SaveQuestionBody = z
  .strictObject({
    ...inputShape,
    /** `updatedAt` as it was read. Refused when someone else changed the question since. */
    seenUpdatedAt: z.iso.datetime(),
  })
  .superRefine(check);
export type SaveQuestionBody = z.infer<typeof SaveQuestionBody>;

export const QuestionParams = z.object({ questionId: z.guid() });
export type QuestionParams = z.infer<typeof QuestionParams>;

/** With its right answers, so only for someone who may change courses. */
export const Question = z.object({
  id: z.guid(),
  kind: QuestionKind,
  text: z.string(),
  options: z.array(QuestionOption),
  accepted: z.array(z.string()),
  explanation: z.string().nullable(),
  category: z.string().nullable(),
  /** Set while it is put away: the list leaves it out. */
  archivedAt: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
export type Question = z.infer<typeof Question>;

/** `search` looks in the words of the question. `category` is the whole name of one. */
export const QuestionListQuery = LibraryListQuery.pick({
  cursor: true,
  limit: true,
  search: true,
  archived: true,
}).extend({
  category: Category.min(1).optional(),
  /** Only these questions, with commas between them, also the archived ones. */
  ids: z
    .string()
    .transform((ids) => ids.split(','))
    .pipe(z.array(z.guid()).max(MAX_SET_QUESTIONS))
    .optional(),
});
export type QuestionListQuery = z.infer<typeof QuestionListQuery>;

/** Newest first. `total` counts what fits the search and the category, over all pages. */
export const QuestionList = pageOf(Question).extend({
  total: z.int().min(0),
  /** The categories of all questions, archived ones too, by name. */
  categories: z.array(z.string()),
});
export type QuestionList = z.infer<typeof QuestionList>;
