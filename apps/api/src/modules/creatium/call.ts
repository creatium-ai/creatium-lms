import { jsonWithin } from '@open-lms/connectors/read-answer';
import { type CreatiumCheckResult } from '@open-lms/contracts';
import { PassThrough, pipeline, Readable } from 'node:stream';
import { type ReadableStream as WebStream } from 'node:stream/web';
import { z } from 'zod';
import { type RawBody } from '../../http/raw-body.js';

export type CreatiumProblem = Exclude<CreatiumCheckResult['result'], 'ok'>;

/** Why Creatium gave no answer. It has none of Creatium's own words, which could repeat the key. */
export class CreatiumError extends Error {
  constructor(
    readonly reason: CreatiumProblem,
    readonly status?: number,
  ) {
    super(`Creatium: ${reason}`);
    this.name = 'CreatiumError';
  }
}

const REASONS: Readonly<Record<number, CreatiumProblem>> = {
  401: 'key_refused',
  402: 'limit_reached',
  403: 'no_access',
  429: 'limit_reached',
};

const Answer = z.object({ ok: z.literal(true), data: z.unknown() });
const NotFound = z.object({
  ok: z.literal(false),
  error: z.object({ code: z.literal('not_found') }),
});

/** Far more than the longest list of themes or presenters. */
const MOST_BYTES = 4 * 1024 * 1024;

interface Answered {
  response: Response;
  /** Ends the wait, also while the body is still coming. */
  signal: AbortSignal;
}

/** Undefined for whatever is not JSON, is too long or does not end. */
const jsonOf = ({ response, signal }: Answered): Promise<unknown> =>
  jsonWithin(response, { most: MOST_BYTES, signal }).catch(() => undefined);

/**
 * Creatium's own no. Its gateway also answers 404 while Creatium is being deployed, and that says
 * nothing about a course that may be paid for: it counts as no answer, so it is asked again.
 */
async function refusal(answered: Answered): Promise<CreatiumError> {
  const { status, body } = answered.response;
  if (status !== 404) {
    // Nobody reads it, and an unread body keeps its connection.
    await body?.cancel();
  } else if (!NotFound.safeParse(await jsonOf(answered)).success) {
    return new CreatiumError('unreachable');
  }
  return new CreatiumError(REASONS[status] ?? 'unreachable', status);
}

export interface CreatiumCall {
  address: string;
  key: string;
  timeoutMs: number;
  fetch?: typeof fetch;
}

interface Sent {
  body: object;
  /** Creatium answers a second request with the same one from the first, and makes nothing. */
  idempotencyKey?: string;
}

/** One request to Creatium: no retry, no redirect, and an end to the wait. */
async function request(
  path: string,
  { address, key, timeoutMs, fetch: send = fetch }: CreatiumCall,
  headers: Record<string, string>,
  body?: object,
): Promise<Answered> {
  const signal = AbortSignal.timeout(timeoutMs);
  let response: Response;
  try {
    response = await send(`${address}${path}`, {
      ...(body && { method: 'POST', body: JSON.stringify(body) }),
      headers: { 'x-api-key': key, ...headers },
      // A redirect would carry the key to an address nobody chose.
      redirect: 'error',
      signal,
    });
  } catch {
    throw new CreatiumError('unreachable');
  }
  if (!response.ok) {
    throw await refusal({ response, signal });
  }
  return { response, signal };
}

async function dataOf(answered: Answered): Promise<unknown> {
  // Something between here and Creatium, such as a proxy's sign-in page, can also answer 200.
  const answer = Answer.safeParse(await jsonOf(answered));
  if (!answer.success) {
    throw new CreatiumError('unreachable', answered.response.status);
  }
  return answer.data.data;
}

const JSON_TYPE = 'application/json';

export const readCreatium = async (path: string, call: CreatiumCall): Promise<unknown> =>
  dataOf(await request(path, call, { accept: JSON_TYPE }));

/** Sends Creatium something, with a key when it makes something of it. */
export async function sendToCreatium(
  path: string,
  { body, idempotencyKey }: Sent,
  call: CreatiumCall,
): Promise<unknown> {
  const headers = {
    accept: JSON_TYPE,
    'content-type': JSON_TYPE,
    ...(idempotencyKey !== undefined && { 'idempotency-key': idempotencyKey }),
  };
  return dataOf(await request(path, call, headers, body));
}

/** A file from Creatium, read as an upload is: never held in memory as a whole. */
export async function fetchFromCreatium(path: string, call: CreatiumCall): Promise<RawBody> {
  const { response } = await request(path, call, { accept: 'application/zip' });
  const { body, headers } = response;
  if (!body) {
    throw new CreatiumError('unreachable');
  }
  const length = Number(headers.get('content-length') ?? undefined);
  return {
    length: Number.isSafeInteger(length) ? length : undefined,
    open: (via = new PassThrough()) => {
      // Ends `via` with the error when the file stops arriving, which whoever reads it then sees.
      pipeline(Readable.fromWeb(body as WebStream), via, () => undefined);
      return via;
    },
  };
}
