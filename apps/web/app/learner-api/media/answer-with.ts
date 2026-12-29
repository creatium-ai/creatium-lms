import type { IncomingMessage, ServerResponse } from 'node:http';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { ReadableStream } from 'node:stream/web';
import { COMPANY_HEADERS } from '@open-lms/contracts';
import { accessTokenOf } from '../../_auth/access-cookie';
import { LMS_ID, openLmsIn } from '../../_lms/open-cookie';
import type { Asker, FileRequest } from './pass-on';

export type AskedWithCookies = IncomingMessage & { cookies: Partial<Record<string, string>> };

const READS = new Set(['GET', 'HEAD']);
const NOT_ALLOWED = 405;
const ANSWER_LISTENERS = 30;

function rangeOf(req: IncomingMessage): Headers {
  const headers = new Headers();
  for (const name of ['range', 'if-range']) {
    const value = req.headers[name];
    if (typeof value === 'string') {
      headers.set(name, value);
    }
  }
  return headers;
}

/**
 * Answers a player or a viewer over the plain Node response. A route handler cannot do it: Next drops the
 * length of the answer there, and Safari on an iPhone may not play a part without one.
 */
export async function answerWith(
  req: IncomingMessage,
  res: ServerResponse,
  send: (asked: FileRequest) => Promise<Response>,
): Promise<void> {
  const method = req.method ?? '';
  if (!READS.has(method)) {
    res.writeHead(NOT_ALLOWED, { allow: 'GET, HEAD' }).end();
    return;
  }
  // Next and the pipeline below listen to one answer more than ten times: no leak, no warning.
  res.setMaxListeners(ANSWER_LISTENERS);
  const left = new AbortController();
  res.once('close', () => left.abort());
  const asked = { method, headers: rangeOf(req), signal: left.signal };
  const answer = await send(asked);
  res.writeHead(answer.status, Object.fromEntries(answer.headers));
  if (answer.body === null) {
    res.end();
    return;
  }
  try {
    await pipeline(Readable.fromWeb(answer.body as ReadableStream), res);
  } catch {
    // The person left or moved on in the file, or the API stopped: the browser asks again.
  }
}

/** Who is signed in, by these cookies, and which LMS the page that asks was made for. */
export function askerOf(req: AskedWithCookies): Asker {
  const get = (name: string) => {
    const value = req.cookies[name];
    return value === undefined ? undefined : { value };
  };
  const page = req.headers[COMPANY_HEADERS.page];
  return {
    signIn: accessTokenOf({ get }),
    lms: openLmsIn({ get }),
    // One that is no LMS is still named, so that the API refuses it.
    ...(typeof page === 'string' && page !== ''
      ? { pageLms: LMS_ID.test(page) ? page : 'none' }
      : {}),
  };
}
