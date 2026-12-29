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

export function courseTitles(items) {
  const titles = new Map();
  for (const row of items) {
    if (typeof row?.course?.title === 'string') {
      titles.set(row.enrolmentId, row.course.title.slice(0, 160));
    }
  }
  return titles;
}

export function read(site, automatic, request) {
  const { session, data, window } = site;
  if (!automatic && window && !window.isDestroyed()) {
    return readCourses(window.webContents, new URL(data.address).origin, true);
  }
  return backgroundCourses(request.bind(null, session), data.address, data.id, !automatic);
}
