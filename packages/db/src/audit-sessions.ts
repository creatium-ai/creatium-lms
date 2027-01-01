import { id, oneOf } from './audit-roles.js';
import { ATTENDANCE } from './schema.js';

/** Which lesson, and when the date starts. Who is on it is not in the record. */
export type SessionDatePlanned = { itemId: string; startsAt: string };

const MARKS = [...ATTENDANCE, 'none'] as const;
/** In which course, and what the mark says now. */
export type AttendanceMarked = { courseId: string; mark: (typeof MARKS)[number] };

function moment(value: unknown): string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value)) {
    throw new Error('audit: a start is recorded as a moment in UTC');
  }
  return value;
}

const planned = ({ itemId, startsAt }: SessionDatePlanned): SessionDatePlanned => ({
  itemId: id(itemId),
  startsAt: moment(startsAt),
});

const marked = ({ courseId, mark }: AttendanceMarked): AttendanceMarked => ({
  courseId: id(courseId),
  mark: oneOf(MARKS, mark, 'a mark of attendance'),
});

export interface SessionAudit {
  'course.session_date_added': SessionDatePlanned;
  'course.session_date_changed': SessionDatePlanned;
  'course.session_date_canceled': SessionDatePlanned;
  'enrolment.attendance_marked': AttendanceMarked;
}

export const SESSION_DETAILS = {
  'course.session_date_added': planned,
  'course.session_date_changed': planned,
  'course.session_date_canceled': planned,
  'enrolment.attendance_marked': marked,
};

export const SESSION_TARGETS = {
  'course.session_date_added': 'course',
  'course.session_date_changed': 'course',
  'course.session_date_canceled': 'course',
  'enrolment.attendance_marked': 'person',
} as const satisfies Record<keyof SessionAudit, string>;
