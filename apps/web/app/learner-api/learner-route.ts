import 'server-only';
import { MY_COURSES_PATH } from '../(learner)/_ui/routes';
import type { BrandPicture, Captions } from '@open-lms/contracts';
import type { ApiFailure, ApiResult } from '../_api/call';
import { jsonBody } from './json-body';

/**
 * The browser's way to the learner API calls: same-origin route handlers that run the call on the
 * web server, where the access token is. They are plain addresses (not server actions) so the
 * last progress report can still be sent with `keepalive` while the page is going away.
 */

const SAME_ORIGIN = 'same-origin';
const READ_ONLY = new Set(['GET', 'HEAD']);
export const ANSWER_HEADERS = {
  'cache-control': 'no-store',
  'cross-origin-resource-policy': SAME_ORIGIN,
  'x-content-type-options': 'nosniff',
};
const SERVER_ERROR = 500;
const FIRST_FAILURE_STATUS = 400;
const TOO_LARGE = 413;

function hostOf(origin: string | null): string | null {
  return origin !== null && URL.canParse(origin) ? new URL(origin).host : null;
}

// A proxy in front of the web server may rewrite Host and pass the public one on.
function ownHosts(request: Request): (string | null | undefined)[] {
  const forwarded = request.headers.get('x-forwarded-host')?.split(',')[0]?.trim();
  return [request.headers.get('host'), forwarded].filter(Boolean);
}

/**
 * True for a request made by this site's own pages. A browser says where a request comes from in
 * `Sec-Fetch-Site`; one too old to send it must name this site as the `Origin` of a write.
 */
export function isSameOrigin(request: Request): boolean {
  const site = request.headers.get('sec-fetch-site');
  if (site !== null) {
    return site === SAME_ORIGIN;
  }
  const origin = hostOf(request.headers.get('origin'));
  if (origin === null) {
    return READ_ONLY.has(request.method);
  }
  return ownHosts(request).includes(origin);
}

const answer = (status: number, body: unknown): Response =>
  Response.json(body, { status, headers: ANSWER_HEADERS });

export const refuse = (
  status: number,
  code: string,
  requestId: string | null = null,
  named: Pick<ApiFailure, 'paths' | 'line' | 'column'> = {},
): Response => answer(status, { error: { code, requestId, ...named } });

/**
 * A failure of the server's own is always a 500 here, never a 502, 503 or 504: a host may put its
 * own page in place of those (DigitalOcean does), and the page would lose the code it explains.
 */
function statusOf({ code, status }: ApiFailure): number {
  const isRefusal = status >= FIRST_FAILURE_STATUS && status < SERVER_ERROR;
  return isRefusal && code !== 'unexpected' && code !== 'unreachable' ? status : SERVER_ERROR;
}

export interface LearnerRouteInput<P> {
  params: P;
  /** The parsed JSON body; undefined for a route that takes none. */
  body: unknown;
}

type Run<T, P> = (input: LearnerRouteInput<P>, request: Request) => Promise<ApiResult<T>>;

/** The kind of error only: its words may hold what a learner sent. */
export function logCrash(error: unknown): void {
  console.error('A learner route failed:', error instanceof Error ? error.name : 'unknown');
}

export interface RouteOptions {
  /** The route takes a JSON body. */
  body?: boolean;
  /** The page has words for what the API names in a refusal, so it is passed on. Never its text. */
  paths?: boolean;
}

/** Declares a learner route handler: refuses other sites, runs the call, answers without detail. */
export function learnerRoute<T, P = object>(run: Run<T, P>, options: RouteOptions = {}) {
  return async function handler(
    request: Request,
    context: { params: Promise<P> },
  ): Promise<Response> {
    if (!isSameOrigin(request)) {
      return refuse(403, 'forbidden');
    }
    const body = options.body ? await jsonBody(request) : { value: undefined };
    if (typeof body === 'string') {
      return refuse(body === 'payload_too_large' ? TOO_LARGE : FIRST_FAILURE_STATUS, body);
    }
    try {
      const result = await run({ params: await context.params, body: body.value }, request);
      if (result.ok) {
        return answer(200, result.data);
      }
      const { code, requestId, paths, line, column, limit, refused } = result.failure;
      if (limit !== undefined) {
        return answer(statusOf(result.failure), { error: { code, requestId, limit, refused } });
      }
      return refuse(
        statusOf(result.failure),
        code,
        requestId,
        options.paths ? { paths, line, column } : {},
      );
    } catch (error) {
      logCrash(error);
      return refuse(SERVER_ERROR, 'unexpected');
    }
  };
}

// Even a versioned link has to check again in case the organisation closed.
const FILE_CACHE = 'private, no-store';
// Each step of a sign-in shows the company's pictures again, so the browser keeps them as long as
// the company's look (see companies/[company]/look): a minute, and a closed company is gone then.
const ANY_SITE_CACHE = 'private, max-age=60';

const ANY_SITE = { 'cross-origin-resource-policy': 'cross-origin' };

export interface PictureOptions {
  /** For a picture anyone can see without signing in: Keycloak's pages, at another address, show it. */
  anySite?: boolean;
}

type Reading<T, P> = (params: P) => Promise<ApiResult<T>>;

/** Declares a route that answers a file itself, made by `toFile` from what the API said. */
function fileRoute<T, P>(
  read: Reading<T, P>,
  toFile: (data: T) => { type: string; body: BodyInit },
  { anySite = false, name }: PictureOptions & { name?: string } = {},
) {
  return async function handler(
    request: Request,
    context: { params: Promise<P> },
  ): Promise<Response> {
    if (!anySite && !isSameOrigin(request)) {
      return refuse(403, 'forbidden');
    }
    try {
      const result = await read(await context.params);
      if (!result.ok) {
        return refuse(statusOf(result.failure), result.failure.code, result.failure.requestId);
      }
      const { type, body } = toFile(result.data);
      return new Response(body, {
        headers: {
          ...ANSWER_HEADERS,
          ...(anySite ? ANY_SITE : {}),
          'cache-control': anySite ? ANY_SITE_CACHE : FILE_CACHE,
          'content-type': type,
          ...(name ? { 'content-disposition': `attachment; filename=${name}` } : {}),
        },
      });
    } catch (error) {
      logCrash(error);
      return refuse(SERVER_ERROR, 'unexpected');
    }
  };
}

/** A font is already a bounded binary response with a version and the decoded byte count. */
export function learnerFont(read: (request: Request, slot: string) => Promise<Response>) {
  return async function handler(
    request: Request,
    context: { params: Promise<{ slot: string }> },
  ): Promise<Response> {
    if (!isSameOrigin(request)) {
      return refuse(403, 'forbidden');
    }
    try {
      const file = await read(request, (await context.params).slot);
      const headers = new Headers(file.headers);
      headers.set('cross-origin-resource-policy', SAME_ORIGIN);
      headers.set('x-content-type-options', 'nosniff');
      headers.set('cache-control', FILE_CACHE);
      return new Response(file.body, { status: file.status, headers });
    } catch (error) {
      logCrash(error);
      return refuse(SERVER_ERROR, 'unexpected');
    }
  };
}

/** Declares a learner route that answers a picture's own bytes. */
export const learnerPicture = <P = object>(
  read: Reading<BrandPicture, P>,
  options?: PictureOptions,
) =>
  fileRoute(
    read,
    ({ contentType, data }) => ({ type: contentType, body: Buffer.from(data, 'base64') }),
    options,
  );

/** Declares a learner route that answers captions as the browser's player loads them. */
export const learnerCaptions = <P = object>(read: Reading<Captions, P>) =>
  fileRoute(read, ({ vtt }) => ({ type: 'text/vtt; charset=utf-8', body: vtt }));

/** Declares a learner route that answers a file to save, as `type`. */
function savedFile<P>(read: Reading<ArrayBuffer, P>, type: string, name?: string) {
  const get = fileRoute(read, (body) => ({ type, body }), { name });
  return async (request: Request, context: { params: Promise<P> }) => {
    // Next sends HEAD to GET too. Asking for the file would put it in the audit log.
    if (request.method === 'HEAD') {
      return new Response(null, { status: 405, headers: { allow: 'GET' } });
    }
    return get(request, context);
  };
}

export const learnerZip = <P = object>(read: Reading<ArrayBuffer, P>) =>
  savedFile(read, 'application/zip');

export const learnerPdf = <P = object>(read: Reading<ArrayBuffer, P>) =>
  savedFile(read, 'application/pdf', 'certificate.pdf');

const SEE_OTHER = 303;

export const sendOn = (location: string): Response =>
  new Response(null, {
    status: SEE_OTHER,
    headers: { ...ANSWER_HEADERS, location, 'referrer-policy': 'no-referrer' },
  });

/**
 * Declares a learner route for a form that opens in a new tab: `decide` does the work and says
 * where the tab goes next. The click itself is the navigation, so no pop-up blocker steps in.
 */
export function learnerRedirect<P = object>(decide: (params: P) => Promise<string>) {
  return async function handler(
    request: Request,
    context: { params: Promise<P> },
  ): Promise<Response> {
    if (!isSameOrigin(request)) {
      return refuse(403, 'forbidden');
    }
    try {
      return sendOn(await decide(await context.params));
    } catch (error) {
      logCrash(error);
      return sendOn(MY_COURSES_PATH);
    }
  };
}
