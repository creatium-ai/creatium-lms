import { webUrl } from './address.ts';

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

// Only a handoff from the LMS's auth route can start a hosted session.
// Match the endpoints and client used by the learner web app.
function handoff(url: URL, origin: string, logout: boolean) {
  const path = '/protocol/openid-connect/';
  const params = url.searchParams;
  if (params.get('client_id') !== 'lms-web') {
    return false;
  }
  if (logout) {
    const target = webUrl(params.get('post_logout_redirect_uri') ?? '');
    return url.pathname.endsWith(path + 'logout') && target?.origin === origin;
  }
  return (
    url.pathname.endsWith(path + 'auth') && params.get('redirect_uri') === origin + '/auth/callback'
  );
}

export function navigation(address: string) {
  const origin = new URL(address).origin;
  let until = 0;
  let hosted = '';
  let logout = false;
  function record(path: string, now: number) {
    hosted = '';
    logout = path === '/auth/sign-out';
    until = logout || path === '/auth/sign-in' ? now + 600000 : 0;
  }
  function visit(value: string, top?: boolean, now = Date.now()): Route {
    const route = destination(origin, value, top);
    if (top === false || route === 'blocked') {
      return route;
    }
    const url = new URL(value);
    if (route === 'inside') {
      record(url.pathname, now);
      return route;
    }
    if (now >= until || url.protocol !== 'https:') {
      return 'browser';
    }
    if (!hosted && handoff(url, origin, logout)) {
      hosted = url.origin;
    }
    return hosted === url.origin ? 'inside' : 'browser';
  }
  function trusted(value: string, now = Date.now()) {
    const url = webUrl(value);
    return !!url && (url.origin === origin || (now < until && url.origin === hosted));
  }
  return { visit, trusted, origin };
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
  if (guard.trusted(failed)) {
    return failed;
  }
  return guard.trusted(current) ? current : home;
}
