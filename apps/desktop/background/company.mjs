/* global localStorage, location, fetch, AbortSignal, DOMParser */
import { URL } from 'node:url';
import { name as fallback } from '../brand.mjs';
import { cleanName, pageName } from '../site-name.mjs';

export const validId = (value) =>
  typeof value === 'string' && /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(value);

// A company's own page signs in with its logo and switches to it. Shared pages open the last company.
const SHARED = /^\/(?:(?:learner|admin|account|auth|sign-in|sign-up)(?:\/.*)?)?$/;

export function homeUrl(data) {
  const id = data.homeId ?? data.id;
  const shared = SHARED.test(new URL(data.address).pathname);
  return shared && validId(id) && !data.signedOut
    ? new URL('/account/lms/open?id=' + id, data.address).href
    : data.address;
}

export async function pageCompany(page) {
  const id = await page.executeJavaScriptInIsolatedWorld(1001, [
    { code: "localStorage.getItem('lms_open')" },
  ]);
  return validId(id) ? id : undefined;
}

// Only an absent cookie permits the server's default. Ambiguous cookies fail closed.
export async function companyCookie(session, url) {
  const cookies = await session.cookies.get({ url, name: 'lms_company' });
  if (!cookies.length) {
    return;
  }
  return cookies.length === 1 && validId(cookies[0].value) ? cookies[0].value : null;
}

// The signed-in My LMSs list pairs each exact address with its open link, even
// when two companies share a name. Inspect the links without following them.
async function membership(origin, address, id) {
  if (location.origin !== origin || localStorage.getItem('lms_open') !== id) {
    return;
  }
  const mode = 'same-origin';
  const response = await fetch('/account/lms', {
    mode,
    credentials: mode,
    cache: 'no-store',
    redirect: 'error',
    signal: AbortSignal.timeout(12000),
  });
  if (!response.ok) {
    return;
  }
  const list = new DOMParser().parseFromString(await response.text(), 'text/html');
  const matches = [...list.querySelectorAll('a[href]')].filter(
    (link) => link.querySelector('[data-address]')?.textContent === address,
  );
  if (matches.length === 1 && matches[0].getAttribute('href') === '/account/lms/open?id=' + id) {
    return { id, name: matches[0].querySelector('strong')?.textContent };
  }
}

function knownHome(page, data) {
  if (!page || data.publicName || (data.name && data.name !== fallback)) {
    return {};
  }
  return { name: pageName(page, data) };
}

export async function confirmedHome(page, data, id) {
  if (data.homeId || data.id) {
    return knownHome(page, data);
  }
  const { origin, host, pathname } = new URL(data.address);
  const path = decodeURIComponent(pathname).replace(/\/$/, '');
  if (!path || ['/learner', '/courses', '/admin'].includes(path)) {
    return { name: page && pageName(page, data) };
  }
  const args = JSON.stringify([origin, host + path, id]);
  const code = '(' + membership.toString() + ')(...' + args + ')';
  const match = await page.executeJavaScriptInIsolatedWorld(1001, [{ code }]);
  if (match?.id === id) {
    return { name: cleanName(match.name) };
  }
}

// Runs in the isolated world. The API rejects ?lms when its chosen company differs.
// For actions without their own API request, check one response and keep no data.
async function confirm(origin, id, calendar) {
  const current = () => location.origin === origin && localStorage.getItem('lms_open') === id;
  if (!current()) {
    return false;
  }
  const path = calendar ? 'calendar-link' : 'courses';
  const mode = 'same-origin';
  const response = await fetch('/learner-api/me/' + path + '?lms=' + id, {
    method: 'GET',
    mode,
    credentials: mode,
    cache: 'no-store',
    redirect: 'error',
    signal: AbortSignal.timeout(12000),
    headers: { accept: 'application/json' },
  });
  if (!response.ok) {
    return false;
  }
  const body = await response.json();
  const valid = calendar
    ? body.since === null || typeof body.since === 'string'
    : Array.isArray(body.items);
  return valid && current();
}

export async function confirmPage(page, origin, id, calendar = false) {
  const args = JSON.stringify([origin, id, calendar]);
  const code = '(' + confirm.toString() + ')(...' + args + ')';
  return (await page.executeJavaScriptInIsolatedWorld(1001, [{ code }])) === true;
}
