import {
  DEFAULT_REPORT_FIELDS,
  NewSavedReportBody,
  REPORT_FIELDS,
  type LearnerStatus,
  type ReportField,
  type SavedReport,
} from '@open-lms/contracts';
import type { ChosenAmong } from '../../../courses/_learners/learner-filter';
import { WRONG } from '../_copy';

/** A report as it stands in the form. */
export interface ReportDraft {
  name: string;
  status: LearnerStatus;
  /** Null: everyone the person may see. */
  among: ChosenAmong | null;
  /** Null: every course. The title is missing while it cannot be read. */
  course: { id: string; title?: string } | null;
  fields: readonly ReportField[];
  shared: boolean;
}

export type DraftErrors = Partial<Record<'name' | 'fields', string>>;

const EMPTY: ReportDraft = {
  name: '',
  status: 'late',
  among: null,
  course: null,
  fields: DEFAULT_REPORT_FIELDS,
  shared: false,
};

function amongOf({ unitId, unitName, groupId, groupName }: SavedReport): ChosenAmong | null {
  if (unitId !== null) {
    return { kind: 'team', id: unitId, ...(unitName !== null && { name: unitName }) };
  }
  return groupId === null
    ? null
    : { kind: 'group', id: groupId, ...(groupName !== null && { name: groupName }) };
}

export function draftOf(report: SavedReport | null): ReportDraft {
  if (report === null) {
    return EMPTY;
  }
  const { name, status, courseId, courseTitle, fields, shared } = report;
  const course =
    courseId === null
      ? null
      : { id: courseId, ...(courseTitle !== null && { title: courseTitle }) };
  return { name, status, among: amongOf(report), course, fields, shared };
}

/** With this column, or without it. The columns keep the order of the file. */
export const withField = (
  fields: readonly ReportField[],
  field: ReportField,
  chosen: boolean,
): ReportField[] => REPORT_FIELDS.filter((one) => (one === field ? chosen : fields.includes(one)));

/** What is wrong before anything is sent. */
export function errorsOf({ name, fields }: ReportDraft): DraftErrors {
  const isNamed = NewSavedReportBody.shape.name.safeParse(name).success;
  return {
    ...(isNamed ? {} : { name: WRONG.name }),
    ...(fields.length > 0 ? {} : { fields: WRONG.fields }),
  };
}

const idOf = (among: ChosenAmong | null, kind: ChosenAmong['kind']): string | null =>
  among?.kind === kind ? among.id : null;

export const givenOf = ({ name, status, among, course, fields, shared }: ReportDraft) => ({
  ...{ name, status, shared, fields: [...fields] },
  unitId: idOf(among, 'team'),
  groupId: idOf(among, 'group'),
  courseId: course?.id ?? null,
});
