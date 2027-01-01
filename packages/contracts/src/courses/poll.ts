import { z } from 'zod';
import { NO_CONTROL, oneLine } from './plain-text.js';

export const MAX_POLL_QUESTION_LENGTH = 200;
export const MIN_POLL_OPTIONS = 2;
export const MAX_POLL_OPTIONS = 10;
export const MAX_POLL_OPTION_LENGTH = 120;

const line = (max: number) => z.string().trim().min(1).max(max).refine(oneLine, NO_CONTROL);
const areUnique = (values: readonly string[]): boolean =>
  new Set(values.map((value) => value.toLowerCase())).size === values.length;

/** Whether learners see how everyone answered, once they have answered themselves. */
export const PollShown = z.enum(['after_answer', 'never']);
export type PollShown = z.infer<typeof PollShown>;

export const PollOption = z.object({ id: z.guid(), text: z.string() });
export type PollOption = z.infer<typeof PollOption>;

/** With `id`, an answer the poll has; without, a new one. */
const SavedOption = z.strictObject({
  id: z.guid().toLowerCase().optional(),
  text: line(MAX_POLL_OPTION_LENGTH),
});

/**
 * One question of a course with answers to pick from. Once people answered, an answer is never
 * changed or taken out, and whether names are shown stays as they were told.
 */
export const PollInput = z.strictObject({
  kind: z.literal('poll'),
  question: line(MAX_POLL_QUESTION_LENGTH),
  options: z
    .array(SavedOption)
    .min(MIN_POLL_OPTIONS)
    .max(MAX_POLL_OPTIONS)
    .refine((options) => areUnique(options.map(({ text }) => text)), 'Two answers are the same')
    .refine(
      (options) => areUnique(options.flatMap(({ id }) => id ?? [])),
      'An answer is named twice',
    ),
  /** People may pick several. */
  many: z.boolean().default(false),
  showResults: PollShown.default('after_answer'),
  /** Trainers see who picked what. Learners are told before they answer. */
  withNames: z.boolean().default(false),
});
export type PollInput = z.infer<typeof PollInput>;

/** Only an item can be one. It is done when the learner sends an answer. */
export const PollContent = z.object({
  kind: z.literal('poll'),
  question: z.string(),
  options: z.array(PollOption),
  many: z.boolean(),
  showResults: PollShown,
  withNames: z.boolean(),
});
export type PollContent = z.infer<typeof PollContent>;

const count = z.int().nonnegative();

/**
 * How everyone in the course answered. Every answer is here, also one that nobody picked. Without
 * names, new and changed answers are counted once `SURVEY_GROUP` people gave one.
 */
export const PollResults = z.object({
  /** How many people are counted. With several picks each, the counts add up to more. */
  answered: count,
  counts: z.array(z.object({ optionId: z.guid(), count })),
});
export type PollResults = z.infer<typeof PollResults>;

/** What the learner picked before, and the results where they may see those. */
export const MyPoll = z.object({
  /** Empty until they answer. */
  optionIds: z.array(z.guid()),
  /** Null until they answer, and for a poll that never shows them. */
  results: PollResults.nullable(),
});
export type MyPoll = z.infer<typeof MyPoll>;

export const AnswerPollBody = z.strictObject({
  optionIds: z
    .array(z.guid().toLowerCase())
    .min(1)
    .max(MAX_POLL_OPTIONS)
    .refine(areUnique, 'An answer is named twice'),
  /** What the learner was told about names. The answer is refused if that is no longer so. */
  withNames: z.boolean(),
});
export type AnswerPollBody = z.infer<typeof AnswerPollBody>;

/** One person's answer, for a trainer. */
export const PollPerson = z.object({
  userId: z.guid(),
  displayName: z.string().nullable(),
  /** Only for someone without a name, to tell them apart. */
  email: z.string().nullable(),
  optionIds: z.array(z.guid()),
});
export type PollPerson = z.infer<typeof PollPerson>;

export const MAX_POLL_PEOPLE_SHOWN = 100;

/** What came of a poll, for a trainer. */
export const PollReport = z.object({
  title: z.string(),
  content: PollContent,
  results: PollResults,
  /**
   * Who picked what: the first `MAX_POLL_PEOPLE_SHOWN` the reader may see, by name. The file has all
   * of them. Null for a poll without names: then nothing tells whose answer is whose.
   */
  people: z.array(PollPerson).nullable(),
});
export type PollReport = z.infer<typeof PollReport>;
