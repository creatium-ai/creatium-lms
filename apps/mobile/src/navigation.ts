import { companySlug, webUrl } from './address.ts';

export type Route = 'inside' | 'browser' | 'blocked';

export function destination(origin: string, value: string, top = true): Route {
  if (!top && (value === 'about:blank' || value === 'about:srcdoc')) {
    return 'inside';
  }
  const url = webUrl(value);
  if (!url) {
    return 'blocked';
  }
  if (!top) {
    return url.protocol === 'https:' ? 'inside' : 'blocked';
  }
  return url.origin === origin ? 'inside' : 'browser';
}

const endpoint = '/protocol/openid-connect/';

function signInForm(url: URL, from: string, origin: string) {
  // Android can still name the page before the sign-in. `until` says that the sign-in came last.
  if (webUrl(from)?.origin !== origin) {
    return false;
  }
  // The LMS puts the client and callback in hidden fields. Only the company can be in the URL.
  return (
    url.pathname.endsWith(endpoint + 'auth') && /^([?]lms_company=[a-z0-9-]+)?$/.test(url.search)
  );
}

function redirect(url: URL, origin: string, logout: boolean) {
  const params = url.searchParams;
  const target = webUrl(params.get(logout ? 'post_logout_redirect_uri' : 'redirect_uri') ?? '');
  return (
    params.get('client_id') === 'lms-web' &&
    url.pathname.endsWith(endpoint + (logout ? 'logout' : 'auth')) &&
    target?.origin === origin
  );
}

function session(origin: string) {
  let until = 0;
  let hosted = '';
  let logout = false;
  let left = { host: '', until: 0 };

  function record(path: string, now: number) {
    if (hosted) {
      left = { host: hosted, until: now + 5000 };
    }
    hosted = '';
    logout = path === '/auth/sign-out';
    until = logout || path === '/auth/sign-in' ? now + 600000 : 0;
  }

  function allows(url: URL, now: number, from?: string) {
    if (now >= until || url.protocol !== 'https:') {
      return false;
    }
    if (hosted) {
      return hosted === url.origin;
    }
    const start = from ? !logout && signInForm(url, from, origin) : redirect(url, origin, logout);
    if (start) {
      hosted = url.origin;
      if (!logout) {
        until = Infinity;
      }
    }
    return start;
  }

  function trusted(value: string, now = Date.now()) {
    const url = webUrl(value);
    return !!url && (url.origin === origin || (now < until && url.origin === hosted));
  }

  const begun = (now: number) => now < until;
  const justLeft = (host: string, now: number) => host === left.host && now < left.until;
  return { record, allows, trusted, begun, justLeft };
}

export function navigation(address: string) {
  const origin = new URL(address).origin;
  const { record, allows, trusted, begun, justLeft } = session(origin);
  function visit(value: string, top?: boolean, now = Date.now(), postFrom?: string): Route {
    const route = destination(origin, value, top);
    if (top === false || route === 'blocked') {
      return route;
    }
    const url = new URL(value);
    if (route === 'inside') {
      record(url.pathname, now);
      return route;
    }
    return allows(url, now, postFrom) ? 'inside' : 'browser';
  }

  // The notice that a page started comes late, often after the next page was let through. So it can
  // begin a sign-in but never end one, and the server just left is not opened in the browser.
  function started(value: string, now = Date.now()): Route {
    const url = webUrl(value);
    if (url?.origin === origin && !begun(now) && url.pathname.startsWith('/auth/sign-')) {
      record(url.pathname, now);
    }
    const known = trusted(value, now) || (!!url && justLeft(url.origin, now));
    return known ? 'inside' : destination(origin, value);
  }
  return { visit, trusted, started, origin };
}

export function back(canGoBack: boolean, goBack: () => void) {
  if (canGoBack) {
    goBack();
  }
  return canGoBack;
}

export function failure(offline: boolean, code?: number) {
  return offline || code === -1009 ? 'You’re offline' : 'This page could not be opened';
}

export function retryUrl(
  failed: string,
  current: string,
  guard: ReturnType<typeof navigation>,
  home: string,
) {
  const target = failed || current;
  const url = webUrl(target);
  return url?.origin === guard.origin && !url.pathname.startsWith('/auth/') ? target : home;
}

/** A sign-in asked for in a new tab. The page that asked keeps what is not saved yet. */
export function signInTab(value: string) {
  const path = webUrl(value)?.pathname ?? '';
  return /^\/(?:auth|sign-in)(?:\/|$)/.test(path) || !!companySlug(path);
}

export type Source = { uri: string; method?: 'GET' };

export function nextSource(previous: Source, uri: string): Source {
  // Alternate explicit and default GET so repeated presses change the native source.
  return previous.uri === uri && !previous.method ? { uri, method: 'GET' } : { uri };
}
