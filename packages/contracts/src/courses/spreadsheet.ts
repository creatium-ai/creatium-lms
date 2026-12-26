import { z } from 'zod';
import { ImportCheckResponse } from '../people-import.js';
import { MAX_URL_LENGTH } from './content.js';
import { MAX_CATEGORY_LENGTH, MAX_DESCRIPTION_LENGTH, MAX_TITLE_LENGTH } from './course.js';
import { MAX_COURSE_ITEMS, MAX_COURSE_MODULES, MAX_MODULE_ITEMS } from './modules.js';

export const SPREADSHEET_LIMITS = {
  bytes: 1024 * 1024,
  /** Lessons one file may hold; the line that names the columns is not counted. */
  lines: 2_000,
  courses: 100,
  /** Faults a check names, the first of the file. */
  faultsShown: 200,
} as const;

/** One line for each lesson. The file has to have a course, a lesson and an address. */
export const SPREADSHEET_COLUMNS = [
  'course',
  'description',
  'category',
  'module',
  'lesson',
  'kind',
  'address',
] as const;
export const SpreadsheetColumn = z.enum(SPREADSHEET_COLUMNS);
export type SpreadsheetColumn = z.infer<typeof SpreadsheetColumn>;

/** What a lesson can be. An empty cell is a link. */
export const SPREADSHEET_KINDS = ['link', 'coach', 'roleplay', 'assessment'] as const;
export type SpreadsheetKind = (typeof SPREADSHEET_KINDS)[number];

export const SPREADSHEET_REASONS = [
  /** More cells than the first line names, as when a comma in a title is not in quotes. */
  'extra_cells',
  'missing',
  'too_long',
  /** A line break in a title, or a character nobody can see. */
  'bad_characters',
  'unknown_kind',
  'invalid_address',
  'not_https',
  /** Another line of the course says something else: `otherLine`. */
  'differs',
  'module_on_some_lines',
  'too_many_courses',
  'too_many_modules',
  'too_many_in_module',
  'too_many_lessons',
] as const;
export const SpreadsheetReason = z.enum(SPREADSHEET_REASONS);
export type SpreadsheetReason = z.infer<typeof SpreadsheetReason>;

const Line = z.int().min(1);
const Count = z.int().min(0);

/** What has to be put right, and where. It never repeats what the cell holds. */
export const SpreadsheetFault = z.object({
  /** The first line of the file is 1. */
  line: Line,
  /** Null for the line as a whole. */
  column: SpreadsheetColumn.nullable(),
  reason: SpreadsheetReason,
  otherLine: Line.optional(),
});
export type SpreadsheetFault = z.infer<typeof SpreadsheetFault>;

export const SpreadsheetCourse = z.object({
  /** As the file has it, whatever character it starts with. */
  title: z.string(),
  modules: Count,
  lessons: Count,
  /** A course of this title is here already. The import makes another one. */
  exists: z.boolean(),
});
export type SpreadsheetCourse = z.infer<typeof SpreadsheetCourse>;

/** What the import has to be given back, so that it does what the check showed, and does it once. */
const Checked = z.object({
  /** Stands for this one import. Sent again, it makes nothing twice. */
  send: z.guid(),
  /** Stands for the file and for how many courses had each of its titles. */
  seen: z.string().regex(/^[\da-f]{64}$/),
});

export const SpreadsheetCheckResponse = z.object({
  ...ImportCheckResponse.pick({ encoding: true, ignoredColumns: true }).shape,
  courses: z.array(SpreadsheetCourse),
  faults: z.array(SpreadsheetFault),
  /** Faults that are not in `faults`. */
  faultsLeftOut: Count,
  /** Left out while there is a fault: such a file is not imported. */
  checked: Checked.optional(),
});
export type SpreadsheetCheckResponse = z.infer<typeof SpreadsheetCheckResponse>;

export const SpreadsheetQuery = Checked;
export type SpreadsheetQuery = z.infer<typeof SpreadsheetQuery>;

/** `already_made`: this import was here before, so nothing was written. */
export const SpreadsheetImportResponse = z.object({
  outcome: z.enum(['made', 'already_made']),
  /** How many it made, or how many of them are still there. */
  courses: Count,
});
export type SpreadsheetImportResponse = z.infer<typeof SpreadsheetImportResponse>;

const MOST: Readonly<Record<SpreadsheetColumn, number>> = {
  course: MAX_TITLE_LENGTH,
  description: MAX_DESCRIPTION_LENGTH,
  category: MAX_CATEGORY_LENGTH,
  module: MAX_TITLE_LENGTH,
  lesson: MAX_TITLE_LENGTH,
  kind: MAX_TITLE_LENGTH,
  address: MAX_URL_LENGTH,
};

const FAULT_WORDS: Readonly<
  Record<SpreadsheetReason, (column: SpreadsheetColumn, otherLine?: number) => string>
> = {
  extra_cells: () =>
    'This line has more cells than the first line. Put a text that has a comma in quotes.',
  missing: (column) => `Fill in the ${column}.`,
  too_long: (column) => `Use at most ${MOST[column]} characters for the ${column}.`,
  bad_characters: (column) =>
    `Take out of the ${column} what cannot be seen, such as a line break or a tab.`,
  unknown_kind: () => 'Use link, coach, roleplay or assessment.',
  invalid_address: () => 'Give a full address that starts with https://.',
  not_https: () => 'Give an address that starts with https://.',
  differs: (column, otherLine) =>
    `Use the same ${column} as on line ${otherLine}, or leave it empty.`,
  module_on_some_lines: () => 'Fill in the module on every line of this course.',
  too_many_courses: () =>
    `A file can hold ${SPREADSHEET_LIMITS.courses} courses. Put the others in another file.`,
  too_many_modules: () => `A course can have at most ${MAX_COURSE_MODULES} modules.`,
  too_many_in_module: () => `A module can have at most ${MAX_MODULE_ITEMS} lessons.`,
  too_many_lessons: () => `A course can have at most ${MAX_COURSE_ITEMS} lessons.`,
};

/** What to do about a fault. It holds nothing of the file but a line number. */
export const spreadsheetFaultMessage = ({ reason, column, otherLine }: SpreadsheetFault): string =>
  FAULT_WORDS[reason](column ?? 'course', otherLine);
