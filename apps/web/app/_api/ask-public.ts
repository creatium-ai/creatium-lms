import 'server-only';
import { headers } from 'next/headers';
import type { ZodType } from 'zod';
import { apiBaseUrl } from '../_auth/session';
import { readAnswer, type ApiResult } from './call';
import { peerAddress } from './peer-address';

const TIMEOUT_MS = 30_000;

export const NOT_HERE = {
  ok: false,
  failure: { code: 'not_found', status: 404, requestId: null },
} as const;

const requestHeaders = async (): Promise<Record<string, string>> => ({
  accept: 'application/json',
  'content-type': 'application/json',
  ...peerAddress(await headers()),
});

/** Public calls carry no session. Neither a redirect nor a log may receive a code or password. */
export async function askPublic<T>(
  path: string,
  shape: ZodType<T>,
  body?: unknown,
): Promise<ApiResult<T>> {
  const base = apiBaseUrl();
  if (base === null) {
    return { ok: false, failure: { code: 'unexpected', status: 0, requestId: null } };
  }
  try {
    const response = await fetch(`${base}${path}`, {
      method: body === undefined ? 'GET' : 'POST',
      headers: await requestHeaders(),
      body: JSON.stringify(body),
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    return await readAnswer(response, shape);
  } catch {
    return { ok: false, failure: { code: 'unreachable', status: 0, requestId: null } };
  }
}
