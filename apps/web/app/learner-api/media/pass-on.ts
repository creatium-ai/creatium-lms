import { COMPANY_HEADERS, ERROR_CODES } from '@open-lms/contracts';
import { toSafeReference } from '../../_api/reference';
import { apiBaseUrl } from '../../_auth/api-address';

/**
 * Passes a file on from the API to the browser, a part at a time and never the whole of it in
 * memory. What may be passed on, and with which headers, is up to the kind of file.
 */

/** What a player or a viewer asks for. */
export type FileRequest = Pick<Request, 'method' | 'headers' | 'signal'>;

export interface FileSource {
  baseUrl: string | null;
  fetch?: typeof fetch;
}

/** Where the file is on the API, and who asks when the address is not enough alone. */
export interface Place {
  path: string;
  signIn?: string;
  /** The LMS opened last, for an account that belongs to more than one. */
  lms?: string;
  /** The LMS the asking page was made for. */
  pageLms?: string;
}

/** Whoever the cookies and the address say is asking. */
export interface Asker {
  signIn: string | null;
  lms?: string;
  pageLms?: string;
}

/** What one kind of file is let through as. */
export interface Rules {
  /** The type to answer with, or null for what must not run on this site's own address. */
  typeOf: (answer: Response) => string | null;
  /** On every file, unless the API says otherwise with a header that is passed on. */
  own: Readonly<Record<string, string>>;
  /** The API's own headers that go along with the file. */
  passedOn: readonly string[];
}

const ANSWER_WITHIN_MS = 15_000;
const PARTIAL = 206;
const NOT_THAT_RANGE = 416;
const PLAYABLE = new Set([200, PARTIAL, NOT_THAT_RANGE]);
const BAD_REQUEST = 400;
const BAD_GATEWAY = 502;
const GATEWAY_TIMEOUT = 504;
const SERVER_ERROR = 500;
const ASKED = ['range', 'if-range'];
/** What a browser needs to ask for the next part. */
export const PART_HEADERS = [
  'accept-ranges',
  'content-length',
  'content-range',
  'etag',
  'last-modified',
];
export const OWN_HEADERS = {
  'cache-control': 'no-store',
  'content-disposition': 'inline',
  'cross-origin-resource-policy': 'same-origin',
  'x-content-type-options': 'nosniff',
};

export const refuse = (status: number, code: string, requestId: string | null = null): Response =>
  Response.json({ error: { code, requestId } }, { status, headers: OWN_HEADERS });

function chosen(from: Headers, names: readonly string[]): Record<string, string> {
  return Object.fromEntries(
    names.flatMap((name) => {
      const value = from.get(name);
      return value === null ? [] : [[name, value]];
    }),
  );
}

/** Stops waiting for the API after a while, but lets a file that has begun take its time. */
async function ask(
  request: FileRequest,
  baseUrl: string,
  { path, signIn, lms, pageLms }: Place,
  send: typeof fetch,
): Promise<Response> {
  const slow = new AbortController();
  const timer = setTimeout(() => slow.abort(), ANSWER_WITHIN_MS);
  try {
    return await send(`${baseUrl}${path}`, {
      method: request.method,
      headers: {
        ...chosen(request.headers, ASKED),
        ...(signIn && { authorization: `Bearer ${signIn}` }),
        ...(lms && { [COMPANY_HEADERS.open]: lms }),
        ...(pageLms && { [COMPANY_HEADERS.page]: pageLms }),
        'accept-encoding': 'identity',
      },
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.any([request.signal, slow.signal]),
    });
  } finally {
    clearTimeout(timer);
  }
}

/** The API's refusal, without its words. The answer to a HEAD has none, so its status is all there is. */
async function refusalOf(answer: Response, method: string): Promise<Response> {
  if (method === 'HEAD') {
    const isRefusal = answer.status >= BAD_REQUEST && answer.status < SERVER_ERROR;
    const status = isRefusal ? answer.status : BAD_GATEWAY;
    return new Response(null, { status, headers: OWN_HEADERS });
  }
  const body = (await answer.json().catch(() => null)) as {
    error?: { code?: unknown; requestId?: unknown };
  } | null;
  const code = ERROR_CODES.find((known) => known === body?.error?.code);
  const status = code === undefined || answer.status >= SERVER_ERROR ? BAD_GATEWAY : answer.status;
  return refuse(status, code ?? 'unexpected', toSafeReference(body?.error?.requestId));
}

async function passOn(
  answer: Response,
  method: string,
  { typeOf, own, passedOn }: Rules,
): Promise<Response> {
  if (!PLAYABLE.has(answer.status)) {
    return refusalOf(answer, method);
  }
  const headers = { ...own, ...chosen(answer.headers, passedOn) };
  if (answer.status === NOT_THAT_RANGE) {
    await answer.body?.cancel();
    return new Response(null, { status: NOT_THAT_RANGE, headers });
  }
  const type = typeOf(answer);
  if (type === null) {
    await answer.body?.cancel();
    return refuse(BAD_GATEWAY, 'unexpected');
  }
  return new Response(answer.body, {
    status: answer.status,
    headers: { ...headers, 'content-type': type },
  });
}

/** Asks the API for the file, and answers with it as it comes. */
export async function sendFrom(
  request: FileRequest,
  place: Place,
  rules: Rules,
  source: FileSource = { baseUrl: apiBaseUrl() },
): Promise<Response> {
  if (source.baseUrl === null) {
    console.error('API_BASE_URL is not set, so the web app cannot reach the API.');
    return refuse(BAD_GATEWAY, 'unexpected');
  }
  let answer: Response;
  try {
    answer = await ask(request, source.baseUrl, place, source.fetch ?? fetch);
  } catch {
    return refuse(GATEWAY_TIMEOUT, 'unreachable');
  }
  return passOn(answer, request.method, rules);
}
