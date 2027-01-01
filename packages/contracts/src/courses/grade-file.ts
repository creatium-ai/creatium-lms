import { z } from 'zod';
import { ImportCheckResponse } from '../people-import.js';
import { MAX_SCORE } from './hand-ins.js';

export const GRADE_FILE_LIMITS = {
  bytes: 1024 * 1024,
  /** Lines one file may hold; the line that names the columns is not counted. */
  lines: 1_000,
} as const;

/** One line for each person and lesson. The file has to have every one of these. */
export const GRADE_FILE_COLUMNS = ['email', 'lesson', 'score', 'reason'] as const;
export type GradeFileColumn = (typeof GRADE_FILE_COLUMNS)[number];

/** `existing`: a trainer gave that score already, so nothing changes. */
export const GradeFileOutcome = z.enum(['new', 'existing', 'refused']);
export type GradeFileOutcome = z.infer<typeof GradeFileOutcome>;

export const GRADE_FILE_REASONS = [
  /** More cells than the first line names, as when a comma in a reason is not in quotes. */
  'extra_cells',
  /** Nobody with this email has the course, or not among those the sender may see. */
  'unknown_person',
  'own',
  'unknown_lesson',
  /** Several lessons of the course have the title. */
  'ambiguous_lesson',
  'bad_score',
  'bad_reason',
  /** The same person and lesson are on an earlier line: `otherLine`. */
  'duplicate',
  'not_started',
  /** Work that was handed in gets its score with the review. */
  'not_accepted',
] as const;
export const GradeFileReason = z.enum(GRADE_FILE_REASONS);
export type GradeFileReason = z.infer<typeof GradeFileReason>;

const Line = z.int().min(1);
const Count = z.int().min(0);
const Seen = z.string().regex(/^[\da-f]{128}$/);

export const GradeFileRow = z.object({
  /** The line of the file it starts on; the first line is 1. */
  line: Line,
  typed: z.object({
    email: z.string(),
    lesson: z.string(),
    score: z.string(),
    reason: z.string(),
  }),
  /** Null while nobody is found. */
  person: z.object({ email: z.string(), displayName: z.string().nullable() }).nullable(),
  lessonTitle: z.string().nullable(),
  /** The score that counts now, from 0 to 1. Null for none. */
  now: z.number().nullable(),
  /** The score that is saved, from 0 to 100. Null for a line that is refused. */
  score: z.int().min(0).max(MAX_SCORE).nullable(),
  outcome: GradeFileOutcome,
  /** Set for `refused` only. */
  reason: GradeFileReason.optional(),
  otherLine: Line.optional(),
});
export type GradeFileRow = z.infer<typeof GradeFileRow>;

export const GradeFileCheckResponse = z.object({
  ...ImportCheckResponse.pick({ encoding: true, ignoredColumns: true }).shape,
  counts: z.object({ new: Count, existing: Count, refused: Count }),
  /** Every line, in the order of the file. */
  rows: z.array(GradeFileRow),
  /** Stands for exactly what the file would correct now. Left out when that is nothing. */
  seen: Seen.optional(),
});
export type GradeFileCheckResponse = z.infer<typeof GradeFileCheckResponse>;

/** The `seen` of the check: nothing is saved when the file would by now correct something else. */
export const GradeFileQuery = z.object({ seen: Seen });
export type GradeFileQuery = z.infer<typeof GradeFileQuery>;

export const GradeFileResponse = z.object({
  corrected: Count,
  existing: Count,
  /** Lines that cannot be used. */
  leftOut: Count,
});
export type GradeFileResponse = z.infer<typeof GradeFileResponse>;
