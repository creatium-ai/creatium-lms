import 'server-only';
import {
  AttemptParams,
  ChooseSessionBody,
  MySessionDateParams,
  MySessions,
  RoomAddress,
} from '@open-lms/contracts';
import { callApi, type ApiCallContext, type ApiResult } from './call';
import { callApiFile } from './call-file';

const refused = <T>(code: 'not_found' | 'validation_failed', status: number): ApiResult<T> => ({
  ok: false,
  failure: { code, status, requestId: null },
});

/** Null for anything but an id, which never gets into the address of a call. */
function pathOf(attemptId: string): string | null {
  const params = AttemptParams.safeParse({ attemptId });
  return params.success ? `/me/attempts/${params.data.attemptId}/sessions` : null;
}

/** The dates of one classroom session, and the signed-in person's place on one. */
export async function readMySessions(
  attemptId: string,
  context?: ApiCallContext,
): Promise<ApiResult<MySessions>> {
  const path = pathOf(attemptId);
  return path === null
    ? refused('not_found', 404)
    : callApi({ method: 'GET', path, shape: MySessions }, context);
}

/** Signs up, changes the date or gives it up. What arrives is read as untrusted input. */
export async function chooseMySession(
  attemptId: string,
  input: unknown,
  context?: ApiCallContext,
): Promise<ApiResult<MySessions>> {
  const path = pathOf(attemptId);
  if (path === null) {
    return refused('not_found', 404);
  }
  const body = ChooseSessionBody.safeParse(input);
  return body.success
    ? callApi({ method: 'PUT', path, body: body.data, shape: MySessions }, context)
    : refused('validation_failed', 400);
}

/** The address of the meeting room, for the signed-in person and this moment. */
export async function joinMySession(
  date: { attemptId: string; dateId: string },
  context?: ApiCallContext,
): Promise<ApiResult<RoomAddress>> {
  const params = MySessionDateParams.safeParse(date);
  if (!params.success) {
    return refused('not_found', 404);
  }
  const { attemptId, dateId } = params.data;
  const path = `/me/attempts/${attemptId}/sessions/${dateId}/join`;
  return callApi({ method: 'POST', path, shape: RoomAddress }, context);
}

/** A date of the signed-in person as a file for a calendar. */
export async function readSessionCalendar(
  date: { attemptId: string; dateId: string },
  context?: ApiCallContext,
): Promise<ApiResult<ArrayBuffer>> {
  const params = MySessionDateParams.safeParse(date);
  if (!params.success) {
    return refused('not_found', 404);
  }
  const { attemptId, dateId } = params.data;
  const path = `/me/attempts/${attemptId}/sessions/${dateId}/calendar`;
  return callApiFile({ method: 'GET', path }, context);
}
