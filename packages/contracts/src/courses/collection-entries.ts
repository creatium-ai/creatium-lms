import { z } from 'zod';
import { AttemptParams } from './attempt.js';
import {
  EntriesSeenBy,
  EntryFieldType,
  type EntryField,
  MAX_ENTRY_FIELDS,
  shownFields,
} from './collection-form.js';
import { ContentUrl } from './content.js';
import { CourseParams, MAX_SEARCH_LENGTH, NO_CONTROL, oneLine } from './course.js';
import { MyLessonGroups } from './lesson-groups.js';
import { pageOf, PageQuery } from './paging.js';
import { canBeSeen } from '../seen-name.js';

export const MAX_SHORT_ANSWER = 200;
export const MAX_LONG_ANSWER = 5000;
const Timestamp = z.iso.datetime();

/** What was filled in, by the id of its field. What is left empty can be left out. */
export const EntryAnswers = z
  .record(z.guid(), z.string().max(MAX_LONG_ANSWER))
  .refine((answers) => Object.keys(answers).length <= MAX_ENTRY_FIELDS, 'Too many fields');
export type EntryAnswers = z.infer<typeof EntryAnswers>;

const Filled = {
  answers: EntryAnswers,
  /** Who would read it, as the page said. What is written for the authors alone stays that. */
  seenBy: EntriesSeenBy.optional(),
  /**
   * The set of groups, where the page said that no other group would read it. That stays too. Null
   * for a set that is gone.
   */
  ownGroupIn: z.guid().nullable().optional(),
};

/** `id` is made by the page. Sent again with it, the same entry is added once. */
export const AddEntryBody = z.strictObject({ id: z.guid(), ...Filled });
export type AddEntryBody = z.infer<typeof AddEntryBody>;

/** `was`: when it was last changed, as the page knows it. Changed since, it is refused. */
const Seen = { was: Timestamp };
/** A field that is empty is sent as that. One that is not sent was not there, and is left alone. */
export const ChangeEntryBody = z.strictObject({ ...Seen, ...Filled });
export type ChangeEntryBody = z.infer<typeof ChangeEntryBody>;
export const ApproveEntryBody = z.strictObject(Seen);
export type ApproveEntryBody = z.infer<typeof ApproveEntryBody>;

/** What a refusal names when one person has as many entries as they can. */
export const ENTRIES_FULL = 'entries';

export const MyEntryParams = AttemptParams.extend({ entryId: z.guid() });
export type MyEntryParams = z.infer<typeof MyEntryParams>;
export const CourseEntryParams = CourseParams.extend({ entryId: z.guid() });
export type CourseEntryParams = z.infer<typeof CourseEntryParams>;

/** One filled-in field, with its name as it is now. A field that was taken out is not in it. */
export const ShownAnswer = z.object({
  fieldId: z.guid(),
  label: z.string(),
  type: EntryFieldType,
  value: z.string(),
});
export type ShownAnswer = z.infer<typeof ShownAnswer>;

const entry = {
  id: z.guid(),
  /** Who wrote it, by name only. Null for someone without one. */
  person: z.string().nullable(),
  answers: z.array(ShownAnswer),
  addedAt: Timestamp,
  changedAt: Timestamp,
  /** Only its writer and those who run courses see it until it is approved. */
  waiting: z.literal(true).optional(),
  /** Everyone reads the others. This one was written for those who run courses, and stays so. */
  onlyAuthors: z.literal(true).optional(),
};

export const CollectionEntry = z.object({
  ...entry,
  mine: z.literal(true).optional(),
  /** Of the caller's own: written while no other group was to read it, and that stays so. */
  ownGroup: z.literal(true).optional(),
});
export type CollectionEntry = z.infer<typeof CollectionEntry>;

const Search = z.string().trim().min(1).max(MAX_SEARCH_LENGTH).refine(oneLine, NO_CONTROL);
export const EntriesQuery = PageQuery.extend({ search: Search.optional() });
export type EntriesQuery = z.infer<typeof EntriesQuery>;

/** `group`: only what the people of this group added, of what the caller may read. */
export const MyEntriesQuery = EntriesQuery.extend({ group: z.guid().toLowerCase().optional() });
export type MyEntriesQuery = z.infer<typeof MyEntriesQuery>;

/** What the caller may read of one collection, the newest first. */
export const CollectionEntries = pageOf(CollectionEntry).extend({
  /** How many of the caller's own count toward the lesson now. */
  counted: z.int().min(0),
  /** Left out where everybody is together, and where nobody reads what others add. */
  groups: MyLessonGroups.optional(),
});
export type CollectionEntries = z.infer<typeof CollectionEntries>;

export const CourseEntriesQuery = EntriesQuery.extend({
  show: z.enum(['waiting', 'shown']).default('shown'),
});
export type CourseEntriesQuery = z.infer<typeof CourseEntriesQuery>;

export const CourseEntry = z.object({
  ...entry,
  lesson: z.object({ id: z.guid(), title: z.string() }),
});
export type CourseEntry = z.infer<typeof CourseEntry>;

/** What is in every collection of a course, for those who manage courses and see progress. */
export const CourseEntries = pageOf(CourseEntry).extend({
  /** Whether the caller may let an entry in or remove one. Someone who only audits may not. */
  canChange: z.boolean(),
});
export type CourseEntries = z.infer<typeof CourseEntries>;

/** As it is kept: with the name the field had, so it can still be read once the field is gone. */
export interface KeptAnswer {
  fieldId: string;
  label: string;
  value: string;
}

export type CheckedAnswers =
  | { ok: true; answers: KeptAnswer[] }
  /** The ids of the fields that are missing, or filled in with something else. */
  | { ok: false; wrong: string[] };

const NUMBER = /^-?\d{1,15}(\.\d{1,10})?$/;
const IsoDate = z.iso.date();

/** Null for what is not an answer to this kind of field. */
const READ: Readonly<
  Record<EntryFieldType, (text: string, options: readonly string[]) => string | null>
> = {
  short_text: (text) => (text.length <= MAX_SHORT_ANSWER && oneLine(text) ? text : null),
  long_text: (text) => text,
  number: (text) => (NUMBER.test(text) ? text : null),
  date: (text) => IsoDate.safeParse(text).data ?? null,
  link: (text) => ContentUrl.safeParse(text).data ?? null,
  choice: (text, options) => (options.includes(text) ? text : null),
};

/** Control characters and halves of an emoji can come along with pasted text. Nobody sees them. */
function cleaned(text: string): string {
  const clean = text.replace(/(?![\t\n\r])[\p{Cc}\p{Cs}]/gu, '').trim();
  return canBeSeen(clean) ? clean : '';
}

/** What was filled in as it is kept, or the fields to look at again. The page and the API ask it. */
export function checkAnswers(fields: readonly EntryField[], given: EntryAnswers): CheckedAnswers {
  const shown = shownFields(fields);
  const answers: KeptAnswer[] = [];
  const wrong = Object.keys(given).filter((id) => !shown.some((field) => field.id === id));
  for (const { id, label, type, required, options = [] } of shown) {
    const text = cleaned(given[id] ?? '');
    const value = text === '' ? null : READ[type](text, options);
    if (value !== null) {
      answers.push({ fieldId: id, label, value });
    } else if (required || text !== '') {
      wrong.push(id);
    }
  }
  if (wrong.length > 0) {
    return { ok: false, wrong };
  }
  return answers.length > 0 ? { ok: true, answers } : { ok: false, wrong: [shown[0].id] };
}
