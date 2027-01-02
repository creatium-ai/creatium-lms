import { z } from 'zod';
import { ImportCheckResponse } from '../people-import.js';
import {
  ASSIGN_FILE_LIMITS,
  ASSIGN_FILE_NOTES,
  ASSIGN_FILE_OUTCOMES,
  ASSIGN_FILE_REASONS,
  AssignFileQuery,
} from './assign-file.js';

/** The list another system keeps of who is in which course. The same limits as a spreadsheet. */
export const ENROLMENT_LIST_LIMITS = ASSIGN_FILE_LIMITS;

/** A CSV or an XML file, sent as it is. What it holds says which of the two it is. */
export const ENROLMENT_LIST_TYPE = 'application/octet-stream';

/** The columns of a CSV list. All three have to be there. */
export const ENROLMENT_LIST_COLUMNS = ['email', 'course', 'change'] as const;
export type EnrolmentListColumn = (typeof ENROLMENT_LIST_COLUMNS)[number];

/**
 * The outcomes of a spreadsheet, for a line that adds. And for one that removes: `removes` takes
 * away what a list gave. `stays`: someone in the LMS gave them the course, so no list takes it
 * away. `held`: only a rule or a learning path gives it. `gone`: they do not have the course.
 */
export const ENROLMENT_LIST_OUTCOMES = [
  ...ASSIGN_FILE_OUTCOMES,
  'removes',
  'stays',
  'held',
  'gone',
] as const;
export const EnrolmentListOutcome = z.enum(ENROLMENT_LIST_OUTCOMES);
export type EnrolmentListOutcome = z.infer<typeof EnrolmentListOutcome>;

export const ENROLMENT_LIST_REASONS = [
  ...ASSIGN_FILE_REASONS,
  /** It says neither to add nor to remove. */
  'bad_change',
  /** A teacher, another role or a whole group: only learners are read. */
  'not_learner',
] as const;
export const EnrolmentListReason = z.enum(ENROLMENT_LIST_REASONS);
export type EnrolmentListReason = z.infer<typeof EnrolmentListReason>;

/** `rule_keeps`: taken away, but a rule or a learning path still gives them the course. */
export const ENROLMENT_LIST_NOTES = [...ASSIGN_FILE_NOTES, 'rule_keeps'] as const;
export const EnrolmentListNote = z.enum(ENROLMENT_LIST_NOTES);
export type EnrolmentListNote = z.infer<typeof EnrolmentListNote>;

const Line = z.int().min(1);
const Count = z.int().min(0);

export const EnrolmentListRow = z.object({
  /** The line of a CSV file, or which membership of an XML file it is; the first is 1. */
  line: Line,
  /** What the file says, whether or not the LMS knows it. */
  typed: z.object({ email: z.string(), course: z.string(), change: z.string() }),
  /** Null while nobody is found. */
  person: z.object({ email: z.string(), displayName: z.string().nullable() }).nullable(),
  courseTitle: z.string().nullable(),
  outcome: EnrolmentListOutcome,
  /** Set for `refused` only. */
  reason: EnrolmentListReason.optional(),
  otherLine: Line.optional(),
  notes: z.array(EnrolmentListNote),
});
export type EnrolmentListRow = z.infer<typeof EnrolmentListRow>;

export const EnrolmentListCheckResponse = z.object({
  ...ImportCheckResponse.pick({ encoding: true, ignoredColumns: true }).shape,
  format: z.enum(['csv', 'xml']),
  counts: z.object({
    new: Count,
    returns: Count,
    also: Count,
    existing: Count,
    refused: Count,
    removes: Count,
    stays: Count,
    held: Count,
    gone: Count,
  }),
  /** Whether learners are emailed about a course they get. Nobody is about one that is taken away. */
  courseEmails: z.boolean(),
  /**
   * Every line that is refused, takes a course away or gives one back, then the first of the others.
   */
  rows: z.array(EnrolmentListRow),
  rowsLeftOut: Count,
  /** Stands for exactly what the file would change now. Left out when that is nothing. */
  seen: AssignFileQuery.shape.seen.optional(),
});
export type EnrolmentListCheckResponse = z.infer<typeof EnrolmentListCheckResponse>;

/** What became of the lines. The first two are zero when all of it was so already. */
export const EnrolmentListResponse = z.object({
  given: Count,
  taken: Count,
  unchanged: Count,
  /** Lines that would take away what someone in the LMS gave. */
  stays: Count,
  /** Lines that cannot be used. */
  leftOut: Count,
});
export type EnrolmentListResponse = z.infer<typeof EnrolmentListResponse>;
