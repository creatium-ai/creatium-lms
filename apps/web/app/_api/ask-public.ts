import 'server-only';
import { isIP } from 'node:net';
import { headers } from 'next/headers';
import type { ZodType } from 'zod';
import { apiBaseUrl } from '../_auth/session';
import { readAnswer, type ApiResult } from './call';

const TIMEOUT_MS = 30_000;

export const NOT_HERE = {
  ok: false,
  failure: { code: 'not_found', status: 404, requestId: null },
} as const;

// The edge proxy replaces or appends the peer's address. Ignore any earlier, untrusted entries.
async function requestHeaders(): Promise<Headers> {
  const result = new Headers({ accept: 'application/json', 'content-type': 'application/json' });
  const address = (await headers()).get('x-forwarded-for')?.split(',').at(-1)?.trim();
  if (address && isIP(address)) {
    result.set('x-forwarded-for', address);
  }
  return result;
}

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
