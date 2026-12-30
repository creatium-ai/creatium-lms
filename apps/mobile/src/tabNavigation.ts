import { webUrl } from './address.ts';
import { navigation, signInTab, type Route } from './navigation.ts';

// A stock URL-only popup event cannot safely stand in for a pending native request.
export function windowToken(value: string) {
  return /^lms-window:(?:post:)?[a-f0-9-]{36}$/i.test(value);
}

function signInReturn(page: URL, origin: string, launch: boolean) {
  if (!launch && page.origin === origin && signInTab(page.href)) {
    return page.searchParams.get('returnTo') ?? '/courses';
  }
}

/** Only a form launch can take a child window through an outside tool's HTTPS redirects. */
export function tabNavigation(address: string, token = '') {
  const guard = navigation(address);
  let first = true;
  let returnTo: string | undefined;
  // WebKit knows the method before creating the window. Android reports it
  // when the child intercepts the request, even for forms with no fields.
  let launch = token.startsWith('lms-window:post:');
  function route(url: string, top: boolean, from?: string): Route {
    if (!top) {
      return guard.visit(url, false);
    }
    const page = webUrl(url);
    if (first && page) {
      first = false;
      launch ||= !!from;
      returnTo = signInReturn(page, guard.origin, launch);
    }
    if (launch) {
      return page?.protocol === 'https:' ? 'inside' : 'blocked';
    }
    return guard.visit(url, true, Date.now(), from);
  }
  function started(url: string) {
    if (launch) {
      return webUrl(url)?.protocol === 'https:' ? 'inside' : 'blocked';
    }
    return guard.started(url);
  }
  function signedIn(url: string) {
    const page = webUrl(url);
    return (
      page?.origin === guard.origin && page.pathname + page.search === returnTo && !signInTab(url)
    );
  }
  return { route, started, signedIn, origin: guard.origin };
}
