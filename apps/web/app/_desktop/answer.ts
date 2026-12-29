import 'server-only';
import { SIGN_IN_PATH } from '../_auth/session';
import { isSameOrigin } from '../learner-api/learner-route';
import { unavailable } from './company';
import { ADMIN_DOWNLOADS, LEARNER_DOWNLOADS } from './links';

export function checkRequest(request: Request) {
  return request.method === 'GET' && isSameOrigin(request) ? null : unavailable(403);
}

function wantsPage(request: Request) {
  return request.headers
    .get('accept')
    ?.split(',')
    .some((part) => {
      const [type, ...options] = part.toLowerCase().split(';');
      return (
        type?.trim() === 'text/html' &&
        !options.some((option) => /^\s*q\s*=\s*0(?:\.0*)?\s*$/.test(option))
      );
    });
}

function retry(seconds: number) {
  const minutes = Math.max(1, Math.ceil(seconds / 60));
  return 'Try again in ' + minutes + (minutes === 1 ? ' minute.' : ' minutes.');
}

// Wait for the first bytes before committing the attachment headers.
async function startFile(body: ReadableStream<Uint8Array>, headers: Headers) {
  const reader = body.getReader();
  const first = await reader.read();
  if (first.done) {
    return unavailable(502);
  }
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(first.value);
    },
    async pull(controller) {
      const next = await reader.read();
      if (next.done) {
        controller.close();
      } else {
        controller.enqueue(next.value);
      }
    },
    cancel: (reason) => reader.cancel(reason),
  });
  return new Response(stream, { headers });
}

function message({ status, headers }: Response) {
  if (status === 409) {
    return 'This download has changed. Open the page again.';
  }
  if (status === 429) {
    return 'Too many downloads. ' + retry(Number(headers.get('retry-after')));
  }
  if (status === 502 || status === 404) {
    return 'The download failed. Try again in a minute.';
  }
  return null;
}

function explain({ status, headers }: Response, reason: string, href: string, label: string) {
  const page = `<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Desktop app</title><main><p>${reason}</p>
<a href="${href}">${label}</a></main></html>`;
  headers.set('Content-Type', 'text/html; charset=utf-8');
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");
  return new Response(page, { status, headers });
}

export function downloadRefusal(
  request: Request,
  reason: 'signed_out' | 'disabled',
  admin: boolean,
) {
  const response = unavailable(403);
  if (!wantsPage(request)) {
    return response;
  }
  if (reason === 'disabled') {
    return explain(response, 'This download is turned off.', '/settings', 'Back to settings');
  }
  const returnTo = admin ? ADMIN_DOWNLOADS : LEARNER_DOWNLOADS;
  const href = SIGN_IN_PATH + '?' + new URLSearchParams({ returnTo });
  return explain(response, 'Sign in again to download the app.', href, 'Sign in');
}

export async function downloadAnswer(request: Request, response: Response, admin: boolean) {
  if (!wantsPage(request)) {
    return response;
  }
  if (response.ok && response.body) {
    response = await startFile(response.body, response.headers).catch(() => unavailable(502));
  }
  const reason = message(response);
  const back = admin ? ADMIN_DOWNLOADS : LEARNER_DOWNLOADS;
  return reason ? explain(response, reason, back, 'Back to downloads') : response;
}
