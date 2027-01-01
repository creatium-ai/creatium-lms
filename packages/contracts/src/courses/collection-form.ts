import { z } from 'zod';
import { canBeSeen, NOT_SEEN } from '../seen-name.js';
import { LessonGroups, ShownLessonGroups } from './lesson-groups.js';

/** What somebody can fill in, in the order the kinds are offered. */
export const ENTRY_FIELD_TYPES = [
  'short_text',
  'long_text',
  'number',
  'date',
  'link',
  'choice',
] as const;
export const EntryFieldType = z.enum(ENTRY_FIELD_TYPES);
export type EntryFieldType = z.infer<typeof EntryFieldType>;

/** Of those that are shown. */
export const MAX_ENTRY_FIELDS = 8;
/** With those an author took out, which are kept for what was written in them. */
const MAX_KEPT_FIELDS = 40;
export const MAX_FIELD_LABEL = 100;
export const MAX_FIELD_OPTIONS = 20;
export const MAX_ENTRIES_NEEDED = 10;

const Label = z
  .string()
  .trim()
  .min(1)
  .max(MAX_FIELD_LABEL)
  .regex(/^[^\p{Cc}\p{Cs}]*$/u, 'Control characters are not allowed')
  .refine(canBeSeen, NOT_SEEN);

export const EntryField = z
  .strictObject({
    /** Made by the page. It stays the same for as long as the lesson has the field. */
    id: z.guid(),
    label: Label,
    type: EntryFieldType,
    required: z.boolean(),
    /** Only for `choice`: what there is to choose from. */
    options: z
      .array(Label)
      .min(2)
      .max(MAX_FIELD_OPTIONS)
      .refine((all) => new Set(all).size === all.length, 'Two answers are the same')
      .optional(),
    /** Taken out by the author. Nobody fills it in or reads it, and what was written in it stays. */
    hidden: z.literal(true).optional(),
  })
  .refine(({ type, options }) => (type === 'choice') === (options !== undefined), {
    path: ['options'],
    message: 'Only a field to choose from has answers, and it needs them',
  });
export type EntryField = z.infer<typeof EntryField>;

export const shownFields = (fields: readonly EntryField[]): EntryField[] =>
  fields.filter(({ hidden }) => !hidden);

const Fields = z
  .array(EntryField)
  .max(MAX_KEPT_FIELDS)
  .refine((fields) => shownFields(fields).length > 0, 'A form needs a field')
  .refine(
    (fields) => shownFields(fields).length <= MAX_ENTRY_FIELDS,
    `A form has at most ${MAX_ENTRY_FIELDS} fields`,
  )
  .refine(
    (fields) => new Set(fields.map(({ id }) => id)).size === fields.length,
    'A field is in it twice',
  );

/** `everyone`: all people in the course. `authors`: who wrote it, and those who run courses. */
export const EntriesSeenBy = z.enum(['everyone', 'authors']);
export type EntriesSeenBy = z.infer<typeof EntriesSeenBy>;

const settings = {
  seenBy: EntriesSeenBy,
  /** An entry waits until someone who manages courses and sees progress lets it in. */
  approval: z.boolean(),
  /** How many entries of one person make the lesson done. */
  entriesNeeded: z.int().min(1).max(MAX_ENTRIES_NEEDED),
};

/** A small form that people fill in, and the list of what came in. Only an item can be one. */
export const CollectionInput = z.strictObject({
  kind: z.literal('collection'),
  fields: Fields,
  ...settings,
  /** Left out, it stays as it is. Null: everybody together. */
  groups: LessonGroups.nullable().optional(),
});
export type CollectionInput = z.infer<typeof CollectionInput>;

export const CollectionContent = z.object({
  kind: z.literal('collection'),
  fields: z.array(EntryField),
  ...settings,
  /** Left out for everybody together, and in what a learner gets. */
  groups: ShownLessonGroups.optional(),
});
export type CollectionContent = z.infer<typeof CollectionContent>;
