import 'server-only';
import {
  AttendanceMarked,
  CourseSessions,
  RoomAddress,
  SavedSessionDate,
  SessionPeople,
  type AddSessionDateBody,
  type ChangeSessionDateBody,
  type MarkAttendanceBody,
  type SessionDateParams,
} from '@open-lms/contracts';
import { callAdminApi, type ApiResult } from './admin-call';

const dateOf = ({ courseId, dateId }: SessionDateParams): string =>
  `/courses/${courseId}/session-dates/${dateId}`;

/** The classroom sessions of a course with their dates. */
export const fetchSessions = (courseId: string): Promise<ApiResult<CourseSessions>> =>
  callAdminApi({ path: `/courses/${courseId}/sessions`, shape: CourseSessions });

export const addSessionDate = (
  { courseId, itemId }: { courseId: string; itemId: string },
  body: AddSessionDateBody,
): Promise<ApiResult<SavedSessionDate>> =>
  callAdminApi({
    method: 'POST',
    path: `/courses/${courseId}/sessions/${itemId}/dates`,
    body,
    shape: SavedSessionDate,
  });

/** Refused when somebody else changed it since it was read. */
export const changeSessionDate = (
  date: SessionDateParams,
  body: ChangeSessionDateBody,
): Promise<ApiResult<SavedSessionDate>> =>
  callAdminApi({ method: 'PUT', path: dateOf(date), body, shape: SavedSessionDate });

export const cancelSessionDate = (date: SessionDateParams): Promise<ApiResult<SavedSessionDate>> =>
  callAdminApi({ method: 'POST', path: `${dateOf(date)}/cancel`, shape: SavedSessionDate });

const PEOPLE = '100';

/** Who is on a date, of the people the caller may see. */
export function fetchSessionPeople(
  date: SessionDateParams,
  cursor?: string,
): Promise<ApiResult<SessionPeople>> {
  const query = new URLSearchParams({ limit: PEOPLE, ...(cursor && { cursor }) });
  return callAdminApi({ path: `${dateOf(date)}/people?${query.toString()}`, shape: SessionPeople });
}

/** The way into the meeting room, as the one who leads it. */
export const joinSessionRoom = (date: SessionDateParams): Promise<ApiResult<RoomAddress>> =>
  callAdminApi({ method: 'POST', path: `${dateOf(date)}/join`, shape: RoomAddress });

export const markAttendance = (
  date: SessionDateParams,
  body: MarkAttendanceBody,
): Promise<ApiResult<AttendanceMarked>> =>
  callAdminApi({
    method: 'POST',
    path: `${dateOf(date)}/attendance`,
    body,
    shape: AttendanceMarked,
  });
