import { z } from 'zod';
import { ImportCheckResponse } from '../people-import.js';

export const ASSIGN_FILE_LIMITS = {
  bytes: 5 * 1024 * 1024,
  /** Lines one file may hold; the line that names the columns is not counted. */
  lines: 20_000,
  /**
   * Lines a check answers with. Those it refuses or gives back, and those with a day that is not
   * used, are all there, however many.
   */
  rowsShown: 500,
} as const;

/** One line for each person and course. The file has to have an email and a course. */
export const ASSIGN_FILE_COLUMNS = ['email', 'course', 'due', 'ends'] as const;
export type AssignFileColumn = (typeof ASSIGN_FILE_COLUMNS)[number];

/**
 * `returns`: the course was taken from them before. `also`: only a rule or a learning path gives it
 * to them, and now it is assigned to them by hand too. `existing`: it is already, so nothing changes.
 */
export const ASSIGN_FILE_OUTCOMES = ['new', 'returns', 'also', 'existing', 'refused'] as const;
export const AssignFileOutcome = z.enum(ASSIGN_FILE_OUTCOMES);
export type AssignFileOutcome = z.infer<typeof AssignFileOutcome>;

export const ASSIGN_FILE_REASONS = [
  /** More cells than the first line names, as when a comma in a title is not in quotes. */
  'extra_cells',
  'no_person',
  'unknown_person',
  'deactivated',
  'no_course',
  'unknown_course',
  /** Several courses have the title. The address of its page tells them apart. */
  'ambiguous_course',
  /** The same person and course are on an earlier line: `otherLine`. */
  'duplicate',
  'bad_due',
  'bad_end',
  /** Nothing in the file tells whether 3/4/2027 is in March or in April. */
  'unclear_date',
  'due_passed',
  'end_passed',
  'due_after_end',
] as const;
export const AssignFileReason = z.enum(ASSIGN_FILE_REASONS);
export type AssignFileReason = z.infer<typeof AssignFileReason>;

/** What is good to know about a line. A refused one has at most `access_ended`, with `endsNow`. */
export const ASSIGN_FILE_NOTES = [
  'not_published',
  'not_signed_in',
  /** The file has another day than they have, or one nobody can read. For `existing`, theirs stay. */
  'keeps_days',
  /** The same for the end of a course that a rule gives them. The due date of the file is saved. */
  'keeps_end',
  'access_ended',
  /** They had completed the course before it was taken from them. That stays. */
  'completed',
] as const;
export const AssignFileNote = z.enum(ASSIGN_FILE_NOTES);
export type AssignFileNote = z.infer<typeof AssignFileNote>;

const Line = z.int().min(1);
const Count = z.int().min(0);
const Seen = z.string().regex(/^[\da-f]{128}$/);

export const AssignFileRow = z.object({
  /** The line of the file it starts on; the first line is 1. */
  line: Line,
  /** The cells as they were typed, whatever character they start with. */
  typed: z.object({ email: z.string(), course: z.string(), due: z.string(), ends: z.string() }),
  /** Null while nobody is found. */
  person: z.object({ email: z.string(), displayName: z.string().nullable() }).nullable(),
  courseTitle: z.string().nullable(),
  /** The days that are saved, each up to midnight UTC. Null for none, and where theirs stay. */
  due: z.iso.date().nullable(),
  ends: z.iso.date().nullable(),
  /** An earlier due date from a rule or a learning path. It is the one that counts, and not `due`. */
  earlierDue: z.iso.date().nullable(),
  outcome: AssignFileOutcome,
  /** Set for `refused` only. */
  reason: AssignFileReason.optional(),
  otherLine: Line.optional(),
  /** For `due_after_end`: the day their access ends already, when it is that one and not the file's. */
  endsNow: z.iso.date().optional(),
  notes: z.array(AssignFileNote),
});
export type AssignFileRow = z.infer<typeof AssignFileRow>;

export const AssignFileCheckResponse = z.object({
  ...ImportCheckResponse.pick({ encoding: true, ignoredColumns: true }).shape,
  counts: z.object({
    new: Count,
    returns: Count,
    also: Count,
    existing: Count,
    refused: Count,
  }),
  /** Whether learners are emailed about a course they get. */
  courseEmails: z.boolean(),
  /** Lines with a day that is not used, as another one stays or counts. */
  daysNotUsed: Count,
  /**
   * Every refused line, every one that gives a course back, then the others: each with a day that is
   * not used, and the first of the rest.
   */
  rows: z.array(AssignFileRow),
  rowsLeftOut: Count,
  /** Stands for exactly what the file would assign now. Left out when that is nothing. */
  seen: Seen.optional(),
});
export type AssignFileCheckResponse = z.infer<typeof AssignFileCheckResponse>;

/** The `seen` of the check: nothing is saved when the file would by now assign something else. */
export const AssignFileQuery = z.object({ seen: Seen });
export type AssignFileQuery = z.infer<typeof AssignFileQuery>;

/** What became of the lines. All zero but the last two when all of it was there already. */
export const AssignFileResponse = z.object({
  assigned: Count,
  returned: Count,
  also: Count,
  existing: Count,
  /** Lines that cannot be used. */
  leftOut: Count,
});
export type AssignFileResponse = z.infer<typeof AssignFileResponse>;
