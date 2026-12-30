import { webUrl } from './address.ts';

export type Inject = (script: string) => void;
type Message = { url: string; isTopFrame?: boolean; data: string };
const remove = 'DELETE';
type Request =
  | { method: 'GET' }
  | { method: 'PUT'; body: { token: string; key: string; platform: 'android'; timeZone: string } }
  | { method: typeof remove; body: { token: string } };

export function onCompany(origin: string, code: string) {
  return `if (window === window.top && location.origin === ${JSON.stringify(origin)}) {
    ${code}
  }
  true;`;
}

function script(page: URL, id: string, request: Request) {
  const { method } = request;
  const body = 'body' in request ? JSON.stringify(request.body) : undefined;
  const options = {
    method,
    mode: 'same-origin',
    credentials: 'same-origin',
    redirect: 'error',
    cache: 'no-store',
    ...(body && { body, headers: { 'Content-Type': 'application/json' } }),
    keepalive: method === remove,
  };
  const main = page.pathname.startsWith('/admin') ? 'main#admin-main' : 'main#learner-main';
  const signedIn = `document.querySelector('${main}') &&
    !document.querySelector('[data-message], form[action="/auth/sign-in"]')`;
  return onCompany(
    page.origin,
    `
    const send = status => window.ReactNativeWebView.postMessage(
      JSON.stringify({ id: ${JSON.stringify(id)}, status })
    );
    if (location.pathname === ${JSON.stringify(page.pathname)} &&
        (${method === remove ? 'true' : signedIn})) {
      fetch('/learner-api/me/devices', ${JSON.stringify(options)})
        .then(response => {
          const type = response.headers.get('content-type') || '';
          // A server without this address may answer with a page of its own.
          send(response.ok && !type.includes('json') ? 404 : response.status);
        }).catch(() => send(0));
    } else {
      send(0);
    }
  `,
  );
}

function validStatus(status: number) {
  return Number.isInteger(status) && (status === 0 || (status >= 100 && status < 600));
}

function statusOf(data: string, id: string) {
  if (typeof data !== 'string' || data.length > 160) {
    return;
  }
  try {
    const value = JSON.parse(data);
    if (value?.id !== id || Object.keys(value).length !== 2) {
      return;
    }
    const { status } = value;
    if (validStatus(status)) {
      return status as number;
    }
  } catch {
    return;
  }
}

function send(inject: Inject, code: string, cancel: () => void) {
  try {
    inject(code);
  } catch {
    cancel();
  }
}

export function alertBridge(origin: string, inject: Inject, randomId: () => string) {
  let pending: { id: string; finish: (status: number) => void } | undefined;
  function answer({ url, isTopFrame, data }: Message) {
    if (!pending || isTopFrame !== true || webUrl(url)?.origin !== origin) {
      return;
    }
    const status = statusOf(data, pending.id);
    if (status !== undefined) {
      pending.finish(status);
    }
  }
  function cancel() {
    pending?.finish(0);
  }
  function request(page: URL, action: Request) {
    cancel();
    if (page.origin !== origin) {
      return Promise.resolve(0);
    }
    return new Promise<number>((resolve) => {
      const id = randomId();
      const timer = setTimeout(cancel, action.method === remove ? 900 : 10000);
      pending = {
        id,
        finish(status) {
          clearTimeout(timer);
          pending = undefined;
          resolve(status);
        },
      };
      send(inject, script(page, id, action), cancel);
    });
  }
  return { answer, request, cancel };
}
