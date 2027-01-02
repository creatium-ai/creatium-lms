import {
  LEARNERS_FILE_ROWS,
  REPORT_FIELD_LABELS,
  SAVED_REPORT_LIMITS,
  type ReportField,
  type SavedReport,
  type SavedReportSummary,
} from '@open-lms/contracts';
import type { FileProblem } from '../../../_ui/useFileExport';
import { STATUS_WORDS } from '../../courses/_learners/learners-copy';

export const REPORTS_PATH = '/admin/analytics/reports';
export const NEW_PATH = `${REPORTS_PATH}/new`;
export const COURSES_PATH = `${REPORTS_PATH}/courses`;
export const reportPath = (id: string): string => `${REPORTS_PATH}/${id}`;
export const editPath = (id: string): string => `${reportPath(id)}/edit`;
export const filePath = (id: string): string => `${reportPath(id)}/export`;

export const ANALYTICS = 'Analytics';
export const REPORTS = 'Saved reports';
export const LEAD = 'Lists of people and courses you can open again. They are always up to date.';
/** What could not be read, in the plural. */
export const ROWS = 'reports';
export const ADD = 'New report';
export const EMPTY = {
  title: 'No saved reports yet',
  body: 'Save one, such as everyone who is overdue, and open it again any time.',
} as const;
export const EMPTY_READER = {
  title: 'No saved reports yet',
  body: 'Reports that others share with you show here.',
} as const;
export const FULL = `You can have up to ${SAVED_REPORT_LIMITS.reports} reports. Delete one to make another.`;

/** Whose it is, beside its name. */
export function sharedText({ mine, shared, ownerName }: SavedReportSummary): string {
  if (mine) {
    return shared ? 'Shared' : 'Only you';
  }
  return ownerName === null ? 'Shared with you' : `Shared by ${ownerName}`;
}

const scopeText = ({ unitId, unitName, groupId, groupName }: SavedReport): string | null => {
  if (unitId !== null) {
    return unitName;
  }
  return groupId === null ? 'Everyone you can see' : groupName;
};

/** Whether its team, group or course is gone, or not for this person to see. */
export const isMissing = (report: SavedReport): boolean =>
  scopeText(report) === null || (report.courseId !== null && report.courseTitle === null);

/** "Overdue, Sales, every course". */
export function aboutText(report: SavedReport): string {
  const course = report.courseId === null ? 'every course' : report.courseTitle;
  return [STATUS_WORDS[report.status], scopeText(report), course].filter(Boolean).join(', ');
}

/** The header of the file, but for the time, which the screen shows in minutes. */
export const columnText = (field: ReportField): string =>
  field === 'timeSpentSeconds' ? 'Time spent' : REPORT_FIELD_LABELS[field];

export const REPORT = {
  csv: 'Export CSV',
  edit: 'Edit',
  pager: 'Pages of the report',
  loading: 'Loading the report',
  rows: 'people',
  nothing: 'None',
  missing:
    'The team, group or course of this report is gone, or you cannot see it, so nobody is listed.',
  recovered: 'That page link no longer works, so this is the first page.',
  emptyTitle: 'Nobody is in this report now',
  emptyBody: 'People show here as soon as they match.',
} as const;

export const linesText = (count: number): string =>
  count === 1 ? '1 line on this page' : `${count} lines on this page`;

export const EMAIL = {
  label: 'Email it to me',
  never: 'Never',
  week: 'Every Monday',
  month: 'On the 1st of each month',
  saved: 'Saved. You get it by email from the next one on.',
  stopped: 'Saved. You get no more emails about this report.',
  fewer: 'These emails cover fewer people than you see here.',
  widen: 'Include everyone',
} as const;

export const FORM = {
  title: 'Report',
  name: 'Name',
  nameHint: 'Who is overdue',
  status: 'Who to show',
  among: 'Team or group',
  amongTeams: 'Team',
  course: 'Course',
  everyCourse: 'Every course',
  searchCourses: 'Search courses',
  coursesFailed: 'Courses could not be searched just now. Try again.',
  chosenCourse: 'Chosen course',
  columns: 'Columns',
  shared: {
    label: 'Share this report',
    description:
      'Others who see progress can open it. Each of them sees only the people they may see.',
  },
  save: 'Save',
  saving: 'Saving',
  cancel: 'Cancel',
} as const;

export const WRONG = { name: 'Give it a name.', fields: 'Choose at least one column.' } as const;

export const REMOVE = {
  button: 'Delete',
  title: 'Delete this report?',
  mine: 'Nothing happens to the people or their progress. You cannot get the report back.',
  shared:
    'It goes away for everyone it is shared with. Nothing happens to the people or their progress.',
} as const;

export const FILE_PROBLEMS: Readonly<Record<FileProblem, string>> = {
  too_broad: `One file holds up to ${LEARNERS_FILE_ROWS.toLocaleString('en-US')} lines, one for each person and course. Choose fewer people or one course.`,
  refused: 'You can no longer export this report. Reload the page to see why.',
  gone: 'This report is no longer there.',
  failed: 'The file could not be made just now. Try again.',
};

export const GONE = {
  title: 'This report is not here',
  body: 'It was deleted, or it is no longer shared with you.',
  back: 'Back to saved reports',
} as const;
export const NOT_YOURS = {
  title: 'You cannot change this report',
  body: 'Only the person who made it can. You can make one of your own.',
} as const;
