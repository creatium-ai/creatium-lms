import 'server-only';
import type { ApiResult } from '../_api/call';
import { ANSWER_HEADERS, isSameOrigin, logCrash, refuse, sendOn } from './learner-route';

/** A file that is shown, and not saved, comes with the API's word on what it may do. */
const KEPT = [
  'content-type',
  'content-disposition',
  'content-length',
  'content-security-policy',
] as const;

/** The bytes as they come. A browser that stops the download ends the call to the API too. */
function passedOn({ body, headers }: Response): Response {
  const own = KEPT.flatMap((name) => {
    const value = headers.get(name);
    return value === null ? [] : [[name, value] as const];
  });
  return new Response(body, { headers: { ...ANSWER_HEADERS, ...Object.fromEntries(own) } });
}

/**
 * Declares a route for a file the browser saves by itself, as large ones are: the page never holds
 * it. No page is there to explain a refusal, so the browser goes to the one that `instead` names.
 */
export function savedFile<P = object>(
  open: (params: P) => Promise<ApiResult<Response>>,
  instead: (params: P, code: string) => string,
) {
  return async (request: Request, context: { params: Promise<P> }): Promise<Response> => {
    // Next sends HEAD to GET too. Asking for the file would put it in the audit log.
    if (request.method === 'HEAD') {
      return new Response(null, { status: 405, headers: { allow: 'GET' } });
    }
    if (!isSameOrigin(request)) {
      return refuse(403, 'forbidden');
    }
    const params = await context.params;
    try {
      const file = await open(params);
      return file.ok ? passedOn(file.data) : sendOn(instead(params, file.failure.code));
    } catch (error) {
      logCrash(error);
      return sendOn(instead(params, 'unexpected'));
    }
  };
}
