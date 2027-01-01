import 'server-only';
import {
  CloudFileList,
  CloudFilesOpened,
  CloudFileSources,
  CloudProvider,
  ConnectorSignIn,
  CopyCloudFileBody,
  LessonFile,
  ListCloudFilesBody,
  OpenCloudFilesBody,
} from '@open-lms/contracts';
import type { z } from 'zod';
import { callApi, type ApiCall, type ApiCallContext, type ApiResult } from './call';

const PATH = '/cloud-files';
const NOT_FOUND = 404;
// The API gives a provider 25 seconds, and a copy four minutes. Giving up before it would leave
// the person without its answer.
const PROVIDER_TIMEOUT_MS = 30_000;
const COPY_TIMEOUT_MS = 270_000;

const refused = (code: 'not_found' | 'validation_failed', status: number) =>
  ({ ok: false, failure: { code, status, requestId: null } }) as const;

/** Where files can be copied from. Nowhere when this install has connectors turned off. */
export async function listCloudSources(
  context?: ApiCallContext,
): Promise<ApiResult<CloudFileSources>> {
  const call = { method: 'GET', path: PATH, shape: CloudFileSources } as const;
  const result = await callApi(call, context);
  return !result.ok && result.failure.status === NOT_FOUND
    ? { ok: true, data: { items: [] } }
    : result;
}

/** Where to send the new window so that the person can sign in for one file. */
export async function startCloudSignIn(
  given: string,
  context?: ApiCallContext,
): Promise<ApiResult<ConnectorSignIn>> {
  const provider = CloudProvider.safeParse(given);
  if (!provider.success) {
    return refused('not_found', NOT_FOUND);
  }
  const path = `${PATH}/${provider.data}/sign-in`;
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
export const openCloudFiles = (given: unknown, context?: ApiCallContext) =>
  post(
    OpenCloudFilesBody,
    given,
    { path: `${PATH}/open`, shape: CloudFilesOpened, timeoutMs: PROVIDER_TIMEOUT_MS },
    context,
  );

export const listCloudFiles = (given: unknown, context?: ApiCallContext) =>
  post(
    ListCloudFilesBody,
    given,
    { path: `${PATH}/list`, shape: CloudFileList, timeoutMs: PROVIDER_TIMEOUT_MS },
    context,
  );

/** Ends with the page that asked, so a canceled copy stops at the API too. */
export const copyCloudFile = (given: unknown, signal: AbortSignal, context?: ApiCallContext) =>
  post(
    CopyCloudFileBody,
    given,
    { path: `${PATH}/copy`, shape: LessonFile, timeoutMs: COPY_TIMEOUT_MS, signal },
    context,
  );
