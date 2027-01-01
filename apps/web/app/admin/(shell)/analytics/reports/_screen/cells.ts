import type { ReportField, ReportRow } from '@open-lms/contracts';
import type { TableColumn } from '@open-lms/maker-ui';
import { durationText } from '../../../../../(learner)/_courses/course-row';
import { dayText } from '../../../../../_policies/copy';
import { columnText, REPORT } from '../_copy';

const DAYS: ReadonlySet<ReportField> = new Set([
  'enrolledAt',
  'dueAt',
  'completedAt',
  'lastActivityAt',
]);

/** What the file says, with days and times as people write them. */
export function cellText(field: ReportField, value: string | null): string {
  if (value === null || value === '') {
    return REPORT.nothing;
  }
  if (DAYS.has(field)) {
    return dayText(value);
  }
  return field === 'timeSpentSeconds' ? (durationText(Number(value)) ?? REPORT.nothing) : value;
}

/** A column for each chosen field. The name stays in view while the rest scrolls sideways. */
export const columnsOf = (fields: readonly ReportField[]): TableColumn<ReportRow>[] =>
  fields.map((field, index) => ({
    key: field,
    header: columnText(field),
    pinned: index === 0,
    cell: ({ cells }) => cellText(field, cells[index] ?? null),
  }));
