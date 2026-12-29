import { pageOf } from '../chrome/page.mjs';
import { destination } from '../address.mjs';
import { pageName } from '../site-name.mjs';
/* global AbortSignal */
import { URL } from 'node:url';
import { courseCursor, fields, readCourses } from '../reminders/learner.mjs';

export const validId = (value) =>
  typeof value === 'string' && /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(value);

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
    if ([401, 403].includes(response.status)) {
      return null;
    }
    if (!response.ok) {
      const error = new Error('Course list unavailable');
      if ([429, 503].includes(response.status)) {
        throw Object.assign(error, { retryAfter: response.retryAfter });
      }
      throw error;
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

export async function pageCompany(page) {
  const id = await page.executeJavaScriptInIsolatedWorld(1001, [
    { code: "localStorage.getItem('lms_open')" },
  ]);
  return validId(id) ? id : undefined;
}

export function switchedCompany(page, data, id) {
  if (id && data.homeId) {
    return id !== data.homeId;
  }
  const name = pageName(page, data);
  return Boolean((name && data.name && name !== data.name) || (id && data.id && id !== data.id));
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
  const cookies = await session.cookies.get({ url: url.href, name: 'lms_company' });
  return cookies.length === 1 && validId(cookies[0].value) ? cookies[0].value : undefined;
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
  return visible.away || new Set(ids).size > 1;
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
    return { id: cookie && data.id };
  }
  return visible.id && !page.isLoadingMainFrame() ? { id: cookie } : {};
}

export async function away(site) {
  return Boolean((await reminderCompany(site)).away);
}

export async function read(site, automatic, request, display = !automatic) {
  const { session, data, window } = site;
  const current = stillCurrent(site);
  const { id } = await reminderCompany(site);
  if (!current() || !validId(id)) {
    return;
  }
  // Pin the verified home before the first request can race a website switch.
  data.homeId = id;
  const load =
    !automatic && window
      ? readCourses(pageOf(window), new URL(data.address).origin, true, id)
      : backgroundCourses(request.bind(null, session), data.address, id, display);
  const result = await load.catch((error) => ({ error }));
  // Undefined abandons this read. Null is reserved for a verified sign-out.
  if ((await reminderCompany(site)).id !== id || !current()) {
    return;
  }
  if (result && 'error' in result) {
    throw result.error;
  }
  return result;
}
