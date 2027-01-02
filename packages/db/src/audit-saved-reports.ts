import { count } from './audit-people.js';
import { fieldsOf } from './audit-roles.js';

export const REPORT_PARTS = [
  'name',
  'status',
  'unitId',
  'groupId',
  'courseId',
  'fields',
  'shared',
] as const;
export type SavedReportPart = (typeof REPORT_PARTS)[number];

/** What somebody did with a saved report, never whom it is about. Its name can be a person's. */
export interface SavedReportsAudit {
  'saved_report.created': Record<string, never>;
  'saved_report.changed': { changed: SavedReportPart[] };
  'saved_report.deleted': Record<string, never>;
  'saved_report.exported': { lines: string };
  /** They asked for it by email, or not any more. Always for themselves. */
  'saved_report.email_changed': { every: ReportEmailEvery };
}

/** What the log says of how often somebody gets a report. */
type ReportEmailEvery = 'week' | 'month' | 'never';

const none = (): Record<string, never> => ({});

export const SAVED_REPORTS_DETAILS = {
  'saved_report.created': none,
  'saved_report.changed': fieldsOf(REPORT_PARTS),
  'saved_report.deleted': none,
  'saved_report.exported': ({ lines }: { lines: string }) => ({ lines: count(lines) }),
  'saved_report.email_changed': ({ every }: { every: ReportEmailEvery }) => ({ every }),
};

export const SAVED_REPORTS_TARGETS = {
  'saved_report.created': 'saved_report',
  'saved_report.changed': 'saved_report',
  'saved_report.deleted': 'saved_report',
  'saved_report.exported': 'saved_report',
  'saved_report.email_changed': 'saved_report',
} as const;
