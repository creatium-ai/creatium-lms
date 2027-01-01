'use server';

import {
  AddSessionDateBody,
  ChangeSessionDateBody,
  CourseParams,
  MarkAttendanceBody,
  SessionDateParams,
  SessionLessonParams,
  type SessionPeople,
} from '@open-lms/contracts';
import * as api from '../../../../_api/sessions';
import type { RoomAnswer } from '../../../../_ui/meeting-room';
import { failureOf, type Failure } from '../_actions/outcome';

export type SessionOutcome = { kind: 'saved' } | Failure;

const UNREADABLE: SessionOutcome = { kind: 'failed', requestId: null };
type Answer = Awaited<ReturnType<typeof api.addSessionDate>>;
const outcomeOf = (answer: Answer): SessionOutcome =>
  answer.ok ? { kind: 'saved' } : failureOf(answer);

export async function addDate(
  lesson: { courseId: string; itemId: string },
  date: AddSessionDateBody,
): Promise<SessionOutcome> {
  const params = SessionLessonParams.safeParse(lesson);
  const body = AddSessionDateBody.safeParse(date);
  return params.success && body.success
    ? outcomeOf(await api.addSessionDate(params.data, body.data))
    : UNREADABLE;
}

export async function changeDate(
  which: SessionDateParams,
  date: ChangeSessionDateBody,
): Promise<SessionOutcome> {
  const params = SessionDateParams.safeParse(which);
  const body = ChangeSessionDateBody.safeParse(date);
  return params.success && body.success
    ? outcomeOf(await api.changeSessionDate(params.data, body.data))
    : UNREADABLE;
}

export async function cancelDate(which: SessionDateParams): Promise<SessionOutcome> {
  const params = SessionDateParams.safeParse(which);
  return params.success ? outcomeOf(await api.cancelSessionDate(params.data)) : UNREADABLE;
}

const SHUT: readonly string[] = ['conflict', 'not_found'];

/** The address of the meeting room, for this person and this moment. */
export async function joinRoom(which: SessionDateParams): Promise<RoomAnswer> {
  const params = SessionDateParams.safeParse(which);
  if (!params.success) {
    return { trouble: 'failed' };
  }
  const answer = await api.joinSessionRoom(params.data);
  return answer.ok
    ? { url: answer.data.url }
    : { trouble: SHUT.includes(answer.kind) ? 'closed' : 'failed' };
}

/** How many people are on dates to come, by classroom session. Null when it could not be read. */
export async function readSignedUp(courseId: string): Promise<Record<string, number> | null> {
  const params = CourseParams.safeParse({ courseId });
  const answer = params.success ? await api.fetchSessions(params.data.courseId) : null;
  return answer?.ok
    ? Object.fromEntries(answer.data.lessons.map(({ id, signedUp }) => [id, signedUp]))
    : null;
}

/** A page of the people on a date. Null when it could not be read. */
export async function readPeople(
  which: SessionDateParams,
  cursor?: string,
): Promise<SessionPeople | null> {
  const params = SessionDateParams.safeParse(which);
  if (!params.success) {
    return null;
  }
  const answer = await api.fetchSessionPeople(params.data, cursor);
  return answer.ok ? answer.data : null;
}

export async function markPeople(
  which: SessionDateParams,
  mark: MarkAttendanceBody,
): Promise<SessionOutcome> {
  const params = SessionDateParams.safeParse(which);
  const body = MarkAttendanceBody.safeParse(mark);
  if (!params.success || !body.success) {
    return UNREADABLE;
  }
  const answer = await api.markAttendance(params.data, body.data);
  return answer.ok ? { kind: 'saved' } : failureOf(answer);
}
