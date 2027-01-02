import 'server-only';
import {
  CourseBackupList,
  CourseBackupParams,
  CourseBackupSettings,
  ImportCourseQuery,
  type CourseBackupSettingsBody,
} from '@open-lms/contracts';
import { z } from 'zod';
import { callAdminApi, type ApiResult as AdminResult, type ApiSession } from './admin-call';
import {
  askApi,
  callApi,
  readAnswer,
  type ApiCallContext,
  type ApiFailure,
  type ApiResult,
} from './call';
import { ImportedCourse } from './course-file-answer';
import { HOUR_MS } from './forward-upload';

const FILES = '/course-backups';
const SETTINGS = `${FILES}/settings`;

const refused = (code: ApiFailure['code'], status: number): { ok: false; failure: ApiFailure } => ({
  ok: false,
  failure: { code, status, requestId: null },
});

/** How often the LMS makes a file of each course by itself, and how this round stands. */
export const fetchBackupSettings = (
  session?: ApiSession,
): Promise<AdminResult<CourseBackupSettings>> =>
  callAdminApi({ path: SETTINGS, shape: CourseBackupSettings }, session);

export const changeBackupSettings = (
  body: CourseBackupSettingsBody,
  session?: ApiSession,
): Promise<AdminResult<CourseBackupSettings>> =>
  callAdminApi({ method: 'PUT', path: SETTINGS, body, shape: CourseBackupSettings }, session);

/** One page of the files, the newest first. `query` is the API's own query string. */
export const fetchBackups = (
  query: string,
  session?: ApiSession,
): Promise<AdminResult<CourseBackupList>> =>
  callAdminApi({ path: `${FILES}?${query}`, shape: CourseBackupList }, session);

export const deleteBackup = (id: string, session?: ApiSession): Promise<AdminResult<null>> =>
  callAdminApi({ method: 'DELETE', path: `${FILES}/${id}`, shape: z.null() }, session);

/** One file, as it comes: it is never held here as a whole. */
export async function openBackup(
  id: string,
  context?: ApiCallContext,
): Promise<ApiResult<Response>> {
  const params = CourseBackupParams.safeParse({ id });
  if (!params.success) {
    return refused('not_found', 404);
  }
  const path = `${FILES}/${params.data.id}/file`;
  const asked = await askApi({ method: 'GET', path, timeoutMs: HOUR_MS }, context);
  return asked.ok && !asked.data.ok ? readAnswer(asked.data, z.never()) : asked;
}

/** Makes a draft of one file, and waits for it. The same `key` never makes a second one. */
export async function restoreBackup(
  id: string,
  key: string | null,
  context?: ApiCallContext,
): Promise<ApiResult<ImportedCourse>> {
  const params = CourseBackupParams.safeParse({ id });
  const query = ImportCourseQuery.safeParse({ key: key ?? undefined });
  if (!params.success || !query.success) {
    return refused('validation_failed', 400);
  }
  return callApi(
    {
      method: 'POST',
      path: `${FILES}/${params.data.id}/restore`,
      query: query.data,
      shape: ImportedCourse,
      timeoutMs: HOUR_MS,
    },
    context,
  );
}
