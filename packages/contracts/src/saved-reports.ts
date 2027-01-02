import { z } from 'zod';
import { LEARNER_FIELD_LABELS, type LearnerFileField } from './courses/attempt.js';
import { LearnerStatus } from './courses/course-learners-query.js';
import { NO_CONTROL, oneLine } from './courses/course.js';
import { PageQuery } from './courses/paging.js';
import { canBeSeen, NOT_SEEN } from './seen-name.js';
import { NO_HALF_CHARACTER, wholeCharacters } from './whole-characters.js';

export const SAVED_REPORT_LIMITS = {
  name: 120,
  /** Reports one person can have. */
  reports: 50,
  /** Shared reports one company can have. */
  shared: 200,
  /** Reports one person can get by email. */
  emails: 10,
} as const;

/** What a report can say about a person in a course, in the order its columns stand. */
export const REPORT_FIELDS = [
  'name',
  'team',
  'course',
  'status',
  'enrolledAt',
  'dueAt',
  'overdue',
  'completedAt',
  'score',
  'completedByHand',
  'timeSpentSeconds',
  'lastActivityAt',
] as const satisfies readonly (LearnerFileField | 'course')[];
export const ReportField = z.enum(REPORT_FIELDS);
export type ReportField = z.infer<typeof ReportField>;

/** The screen uses the same words as the header of the file. */
export const REPORT_FIELD_LABELS: Record<ReportField, string> = {
  ...LEARNER_FIELD_LABELS,
  course: 'Course',
};

export const DEFAULT_REPORT_FIELDS: readonly ReportField[] = [
  'name',
  'team',
  'course',
  'status',
  'dueAt',
  'overdue',
  'completedAt',
];

const Id = z.guid().toLowerCase();
const Count = z.int().nonnegative();

export const ReportName = z
  .string()
  .trim()
  .min(1, 'Give it a name')
  .max(SAVED_REPORT_LIMITS.name)
  .refine(oneLine, NO_CONTROL)
  .refine(wholeCharacters, NO_HALF_CHARACTER)
  .refine(canBeSeen, NOT_SEEN);

/** Each null is everyone the reader may see, or every course. */
const Settings = {
  name: ReportName,
  status: LearnerStatus,
  /** One team with the teams below it. */
  unitId: Id.nullable(),
  groupId: Id.nullable(),
  courseId: Id.nullable(),
  fields: z
    .array(ReportField)
    .min(1, 'Choose a column')
    .max(REPORT_FIELDS.length)
    .refine((fields) => new Set(fields).size === fields.length, 'Choose each column once'),
  /** Others who read progress can open it, and each of them sees only their own people in it. */
  shared: z.boolean(),
};
const notBoth = ({ unitId, groupId }: { unitId: string | null; groupId: string | null }) =>
  unitId === null || groupId === null;
const NOT_BOTH = { path: ['groupId'], error: 'Choose a team or a group, not both' };

export const NewSavedReportBody = z
  .strictObject({
    ...Settings,
    /** Send the same one again after a lost answer, and the answer is the report already made. */
    key: Id,
  })
  .refine(notBoth, NOT_BOTH);
export type NewSavedReportBody = z.infer<typeof NewSavedReportBody>;

export const SavedReportChangesBody = z
  .strictObject({
    ...Settings,
    /** What the sender saw. Refused (409) when it is another by now. */
    revision: Count,
  })
  .refine(notBoth, NOT_BOTH);
export type SavedReportChangesBody = z.infer<typeof SavedReportChangesBody>;

/** The report its sender saw. Refused (409) when it is another by now. */
export const SavedReportSeen = z.strictObject({
  revision: z
    .string()
    .regex(/^\d{1,9}$/, 'A whole number')
    .transform(Number),
});

/** Each Monday, or on the first of each month. */
export const ReportEvery = z.enum(['week', 'month']);
export type ReportEvery = z.infer<typeof ReportEvery>;

/** Always for the caller: nobody asks for another person. */
export const ReportEmailBody = z.strictObject({
  /** Null to stop. */
  every: ReportEvery.nullable(),
});
export type ReportEmailBody = z.infer<typeof ReportEmailBody>;

export const SavedReportParams = z.object({ id: Id });

export const SavedReportSummary = z.object({
  id: z.guid(),
  name: z.string(),
  status: LearnerStatus,
  shared: z.boolean(),
  /** Whether the caller made it. Only they can change it. */
  mine: z.boolean(),
  /** Who shared it. Null for the caller's own, and for who may not see everyone's names. */
  ownerName: z.string().nullable(),
  updatedAt: z.iso.datetime(),
});
export type SavedReportSummary = z.infer<typeof SavedReportSummary>;

export const SavedReport = SavedReportSummary.extend({
  unitId: z.guid().nullable(),
  groupId: z.guid().nullable(),
  courseId: z.guid().nullable(),
  /** Null without one, and also when it is gone or the caller may not see it. */
  unitName: z.string().nullable(),
  groupName: z.string().nullable(),
  courseTitle: z.string().nullable(),
  fields: z.array(ReportField),
  revision: Count,
  /** Its owner, and for a shared one also who manages the company's settings. */
  canDelete: z.boolean(),
  /**
   * How often the caller gets it by email. Null: not at all. Left out for who can have none, as an
   * auditor, and by an API from before there were any.
   */
  emailEvery: ReportEvery.nullable().optional(),
  /** The emails cover fewer people than this sign-in shows. Asking for them again widens them. */
  emailsFewer: z.literal(true).optional(),
});
export type SavedReport = z.infer<typeof SavedReport>;

export const SavedReports = z.object({
  items: z.array(SavedReportSummary),
  /** Whether the caller can have reports of their own. */
  canCreate: z.boolean(),
});
export type SavedReports = z.infer<typeof SavedReports>;

export const ReportRowsQuery = PageQuery;
export type ReportRowsQuery = z.infer<typeof ReportRowsQuery>;

/** One person in one course. `cells` are the words of the file, one for each of the `fields`. */
export const ReportRow = z.object({
  enrolmentId: z.guid(),
  cells: z.array(z.string().nullable()),
});
export type ReportRow = z.infer<typeof ReportRow>;

export const ReportRows = z.object({
  fields: z.array(ReportField),
  items: z.array(ReportRow),
  nextCursor: z.string().nullable(),
});
export type ReportRows = z.infer<typeof ReportRows>;
