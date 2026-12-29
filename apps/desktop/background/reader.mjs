import { pageOf } from '../chrome/page.mjs';
import { destination } from '../address.mjs';
import { pageName } from '../site-name.mjs';
/* global AbortSignal */
import { URL } from 'node:url';
import { courseCursor, fields, readCourses } from '../reminders/learner.mjs';
import { companyCookie, confirmedHome, pageCompany, validId } from './company.mjs';
export { validId };

// Use the address's own Chromium cookie jar. No bearer token, renderer, content
// script, redirects, or URL supplied in the API response is needed for polling.
export async function backgroundCourses(request, address, id, withTitles = false) {
  if (!validId(id)) {
    return null;
  }
  const url = new URL('/learner-api/me/courses', address);
  url.searchParams.set('lms', id);
  const items = [];
  const seen = new Set();
  const signal = AbortSignal.timeout(15000);
  for (;;) {
    const response = await request(url.href, {
      origin: url.origin,
      credentials: 'same-origin',
      cache: 'no-store',
      redirect: 'error',
      headers: { accept: 'application/json' },
      signal,
    });
    if (!response.ok) {
      return courseFailure(response);
    }
    const batch = await response.json();
    if (!Array.isArray(batch.items) || batch.items.length > 500) {
      throw new Error('Invalid course list');
    }
    items.push(...batch.items.map((row) => fields(row, withTitles)));
    if (!courseCursor(seen, batch.nextCursor)) {
      return { id, items };
    }
    url.searchParams.set('cursor', batch.nextCursor);
  }
}

function courseFailure({ status, retryAfter }) {
  if (status === 409) {
    return;
  }
  if ([401, 403].includes(status)) {
    return null;
  }
  const error = new Error('Course list unavailable');
  if ([429, 503].includes(status)) {
    throw Object.assign(error, { retryAfter });
  }
  throw error;
}

export function switchedCompany(page, data, id) {
  const home = data.homeId ?? data.id;
  if (id && home) {
    return id !== home;
  }
  const name = pageName(page, data);
  return Boolean((home || data.publicName) && name && data.name && name !== data.name);
}

function stillCurrent(site) {
  const { window, companyChange } = site;
  const frame = window && pageOf(window).mainFrame;
  return () =>
    site.companyChange === companyChange &&
    site.window === window &&
    (!window || (!window.isDestroyed() && pageOf(window).mainFrame === frame));
}

export async function cookieCompany(site) {
  const url = new URL('/learner-api/me/courses', site.data.address);
  const session = site.session ?? (site.window && pageOf(site.window).session);
  if (!session) {
    return site.data.id;
  }
  return companyCookie(session, url.href);
}

async function visibleCompany(page, data) {
  if (!page || destination(new URL(data.address).origin, page.getURL()) !== 'inside') {
    return {};
  }
  const id = await pageCompany(page).catch(() => undefined);
  if (page.isDestroyed()) {
    return {};
  }
  return { id, away: switchedCompany(page, data, id) };
}

function differentCompany(data, cookie, visible) {
  const home = data.homeId ?? data.id ?? data.paused?.id;
  const ids = [home, data.id, cookie, visible.id].filter(Boolean);
  return cookie === null || visible.away || new Set(ids).size > 1;
}

// The website can change its company without changing the saved address or partition.
export async function reminderCompany(site) {
  const { data, window } = site;
  const current = stillCurrent(site);
  const page = window && !window.isDestroyed() && pageOf(window);
  const [cookie, visible] = await Promise.all([cookieCompany(site), visibleCompany(page, data)]);
  if (!current() || differentCompany(data, cookie, visible)) {
    return { away: true };
  }
  if (!page) {
    return { id: data.signedOut ? undefined : (data.homeId ?? data.id) };
  }
  return page.isLoadingMainFrame() ? {} : { id: visible.id };
}

export async function away(site) {
  return Boolean((await reminderCompany(site)).away);
}

function courseResult(result, id, home) {
  if (!result) {
    return result;
  }
  if ('error' in result) {
    throw result.error;
  }
  if (result.id === id) {
    return home.name ? { ...result, name: home.name } : result;
  }
}

function loadCourses(site, automatic, request, display, id) {
  const { session, data, window } = site;
  if (!automatic && window) {
    return readCourses(pageOf(window), new URL(data.address).origin, true, id);
  }
  return backgroundCourses(request.bind(null, session), data.address, id, display);
}

export async function read(site, automatic, request, display = !automatic) {
  const { data, window } = site;
  const current = stillCurrent(site);
  const { id } = await reminderCompany(site);
  if (!current() || !validId(id)) {
    return;
  }
  const page = window && pageOf(window);
  const home = await confirmedHome(page, data, id).catch(() => undefined);
  if (!home || !current()) {
    return;
  }
  // The API checks ?lms against its own choice. Only Monitor.refresh saves a successful read.
  const load = loadCourses(site, automatic, request, display, id);
  const result = await load.catch((error) => ({ error }));
  // Undefined abandons this read. Null is reserved for a verified sign-out.
  if ((await reminderCompany(site)).id !== id || !current()) {
    return;
  }
  return courseResult(result, id, home);
}
