import 'server-only';
import {
  AddEntryBody,
  AttemptParams,
  ChangeEntryBody,
  CollectionEntries,
  CollectionEntry,
  MyEntriesQuery,
  MyEntryParams,
} from '@open-lms/contracts';
import { z } from 'zod';
import { callApi, type ApiCallContext, type ApiResult } from './call';

const refused = <T>(code: 'not_found' | 'validation_failed', status: number): ApiResult<T> => ({
  ok: false,
  failure: { code, status, requestId: null },
});

/** Null for anything but ids, which never get into the address of a call. */
function listPath(attemptId: string): string | null {
  const params = AttemptParams.safeParse({ attemptId });
  return params.success ? `/me/attempts/${params.data.attemptId}/entries` : null;
}

export interface EntryAt {
  attemptId: string;
  entryId: string;
}
function entryPath(at: EntryAt): string | null {
  const params = MyEntryParams.safeParse(at);
  const { attemptId, entryId } = params.data ?? at;
  return params.success ? `/me/attempts/${attemptId}/entries/${entryId}` : null;
}

const Asked = MyEntriesQuery.pick({ cursor: true, search: true, group: true });

/** What the signed-in person may read of one collection. */
export async function readMyEntries(
  attemptId: string,
  asked: URLSearchParams,
  context?: ApiCallContext,
): Promise<ApiResult<CollectionEntries>> {
  const path = listPath(attemptId);
  if (path === null) {
    return refused('not_found', 404);
  }
  const query = Asked.safeParse(Object.fromEntries(asked));
  return query.success
    ? callApi({ method: 'GET', path, query: query.data, shape: CollectionEntries }, context)
    : refused('validation_failed', 400);
}

/** Adds an entry. What arrives is read as untrusted input, here and below. */
export async function addMyEntry(
  attemptId: string,
  input: unknown,
  context?: ApiCallContext,
): Promise<ApiResult<CollectionEntry>> {
  const path = listPath(attemptId);
  if (path === null) {
    return refused('not_found', 404);
  }
  const body = AddEntryBody.safeParse(input);
  return body.success
    ? callApi({ method: 'POST', path, body: body.data, shape: CollectionEntry }, context)
    : refused('validation_failed', 400);
}

export async function changeMyEntry(
  at: EntryAt,
  input: unknown,
  context?: ApiCallContext,
): Promise<ApiResult<CollectionEntry>> {
  const path = entryPath(at);
  if (path === null) {
    return refused('not_found', 404);
  }
  const body = ChangeEntryBody.safeParse(input);
  return body.success
    ? callApi({ method: 'PUT', path, body: body.data, shape: CollectionEntry }, context)
    : refused('validation_failed', 400);
}

export async function removeMyEntry(
  at: EntryAt,
  context?: ApiCallContext,
): Promise<ApiResult<null>> {
  const path = entryPath(at);
  return path === null
    ? refused('not_found', 404)
    : callApi({ method: 'DELETE', path, shape: z.null() }, context);
}
