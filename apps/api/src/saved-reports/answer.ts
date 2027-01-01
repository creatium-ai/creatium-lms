import {
  ReportField,
  SAVED_REPORT_LIMITS,
  type SavedReport,
  type SavedReportSummary,
} from '@open-lms/contracts';
import { type ReportOutcome, type ReportRefusal, type SavedReportRow } from '@open-lms/db';
import { ApiError } from '../errors.js';

const conflict = (message: string, path?: string) => (): ApiError =>
  new ApiError('conflict', message, path === undefined ? undefined : [{ path, message }]);

const { reports, shared, emails } = SAVED_REPORT_LIMITS;
const GONE = 'The team, group or course is gone. Choose another';

const REFUSALS: Record<ReportRefusal, () => ApiError> = {
  not_allowed: () => new ApiError('forbidden', 'You are not allowed to do this'),
  not_found: () => new ApiError('not_found', 'There is no such report'),
  not_yours: () => new ApiError('forbidden', 'Only the person who made this report can change it'),
  no_such_choice: conflict(GONE, 'choice'),
  too_many: conflict(`You can have up to ${reports} reports`, 'limit'),
  too_many_shared: conflict(`Your company can share up to ${shared} reports`, 'sharedLimit'),
  too_many_emails: conflict(`You can get up to ${emails} reports by email`, 'emailLimit'),
  made_otherwise: conflict('This report was made already, but not like this', 'body.key'),
  changed: conflict('Someone changed this report, so nothing was saved', 'body.revision'),
  busy: conflict('Someone else is changing reports right now. Try again.'),
};
export const refusalOf = (reason: ReportRefusal): ApiError => REFUSALS[reason]();

/** The columns this version knows. A newer one can have written more. */
export const fieldsOf = ({ fields }: Pick<SavedReportRow, 'fields'>): ReportField[] =>
  fields.flatMap((field) => {
    const known = ReportField.safeParse(field);
    return known.success ? [known.data] : [];
  });

export const toSummary = (report: SavedReportRow): SavedReportSummary => ({
  id: report.id,
  name: report.name,
  status: report.status,
  shared: report.shared,
  mine: report.mine,
  ownerName: report.ownerName,
  updatedAt: report.updatedAt.toISOString(),
});

/** `byEmail`: whether the reader can get reports by email. */
export const toReport = (report: SavedReportRow, byEmail = true): SavedReport => ({
  ...toSummary(report),
  unitId: report.unitId,
  groupId: report.groupId,
  courseId: report.courseId,
  unitName: report.unitName,
  groupName: report.groupName,
  courseTitle: report.courseTitle,
  fields: fieldsOf(report),
  revision: report.revision,
  canDelete: report.canDelete,
  ...(byEmail && { emailEvery: report.emailEvery }),
});

export function reportOr(outcome: ReportOutcome): SavedReport {
  if (!outcome.ok) {
    throw refusalOf(outcome.refused);
  }
  return toReport(outcome.report);
}
