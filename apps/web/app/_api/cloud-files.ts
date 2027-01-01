import 'server-only';
import {
  CloseCloudFilesBody,
  CloudFileList,
  CloudFilesOpened,
  CloudFileSources,
  CloudProvider,
  ConnectorSignIn,
  CopyCloudFileBody,
  LessonFile,
  MyHandInFileParams,
  MyHandIns,
  ListCloudFilesBody,
  OpenCloudFilesBody,
} from '@open-lms/contracts';
import { z } from 'zod';
import { callApi, type ApiCall, type ApiCallContext, type ApiResult } from './call';

/** Whose routes: those for a course, or those for the work of a learner. */
export type CloudUse = 'lesson' | 'hand-in';
const PATHS: Readonly<Record<CloudUse, string>> = {
  lesson: '/cloud-files',
  'hand-in': '/me/cloud-files',
};
const NOT_FOUND = 404;
// The API gives a provider 25 seconds, and a copy four minutes. Giving up before it would leave
// the person without its answer.
const PROVIDER_TIMEOUT_MS = 30_000;
const COPY_TIMEOUT_MS = 270_000;

const refused = (code: 'not_found' | 'validation_failed', status: number) =>
  ({ ok: false, failure: { code, status, requestId: null } }) as const;

/** Where files can be copied from. Nowhere when this install has connectors turned off. */
export async function listCloudSources(
  use: CloudUse,
  context?: ApiCallContext,
): Promise<ApiResult<CloudFileSources>> {
  const call = { method: 'GET', path: PATHS[use], shape: CloudFileSources } as const;
  const result = await callApi(call, context);
  return !result.ok && result.failure.status === NOT_FOUND
    ? { ok: true, data: { items: [] } }
    : result;
}

/** Where to send the new window so that the person can sign in for one file. */
export async function startCloudSignIn(
  use: CloudUse,
  given: string,
  context?: ApiCallContext,
): Promise<ApiResult<ConnectorSignIn>> {
  const provider = CloudProvider.safeParse(given);
  if (!provider.success) {
    return refused('not_found', NOT_FOUND);
  }
  const path = `${PATHS[use]}/${provider.data}/sign-in`;
  return callApi({ method: 'POST', path, shape: ConnectorSignIn }, context);
}

/** A POST with a body that is checked here first. */
async function post<T>(
  body: z.ZodType,
  given: unknown,
  call: Omit<ApiCall<T>, 'method' | 'body'>,
  context?: ApiCallContext,
): Promise<ApiResult<T>> {
  const checked = body.safeParse(given);
  return checked.success
    ? callApi({ method: 'POST', body: checked.data, ...call }, context)
    : refused('validation_failed', 400);
}

/** Hands over what the provider added to the return address. */
export const openCloudFiles = (use: CloudUse, given: unknown, context?: ApiCallContext) =>
  post(
    OpenCloudFilesBody,
    given,
    { path: `${PATHS[use]}/open`, shape: CloudFilesOpened, timeoutMs: PROVIDER_TIMEOUT_MS },
    context,
  );

export const listCloudFiles = (use: CloudUse, given: unknown, context?: ApiCallContext) =>
  post(
    ListCloudFilesBody,
    given,
    { path: `${PATHS[use]}/list`, shape: CloudFileList, timeoutMs: PROVIDER_TIMEOUT_MS },
    context,
  );

/** Forgets a pick that was left. */
export const closeCloudFiles = (use: CloudUse, given: unknown, context?: ApiCallContext) =>
  post(CloseCloudFilesBody, given, { path: `${PATHS[use]}/close`, shape: z.null() }, context);

/** Ends with the page that asked, so a canceled copy stops at the API too. */
export const copyCloudFile = (given: unknown, signal: AbortSignal, context?: ApiCallContext) =>
  post(
    CopyCloudFileBody,
    given,
    { path: `${PATHS.lesson}/copy`, shape: LessonFile, timeoutMs: COPY_TIMEOUT_MS, signal },
    context,
  );

/** The same for the work of a learner. Only ids get into the address. */
export async function copyHandInCloudFile(
  rawParams: unknown,
  given: unknown,
  signal: AbortSignal,
  context?: ApiCallContext,
): Promise<ApiResult<MyHandIns>> {
  const { data } = MyHandInFileParams.safeParse(rawParams);
  if (!data) {
    return refused('not_found', NOT_FOUND);
  }
  const path = `/me/attempts/${data.attemptId}/hand-in-files/${data.fileId}/copy`;
  const call = { path, shape: MyHandIns, timeoutMs: COPY_TIMEOUT_MS, signal };
  return post(CopyCloudFileBody, given, call, context);
}
