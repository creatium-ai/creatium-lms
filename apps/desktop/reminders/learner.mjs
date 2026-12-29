/* global localStorage, fetch, AbortSignal */
import { destination } from '../address.mjs';

// Display metadata is transient. The saved snapshot contains only identifiers and dates.
export function fields(row, withTitles) {
  const { enrolmentId, enrolledAt, dueAt, endsAt, ended, state, countedAs, available } = row;
  return {
    enrolmentId,
    enrolledAt,
    dueAt,
    endsAt,
    ended,
    state,
    countedAs,
    available,
    course: {
      id: row.course?.id,
      ...(withTitles && typeof row.course?.title === 'string'
        ? {
            title: row.course.title.slice(0, 160),
            ...(typeof row.course.coverPhoto === 'string'
              ? { coverPhoto: row.course.coverPhoto.slice(0, 64) }
              : {}),
          }
        : {}),
    },
  };
}

// Each reader follows the opaque course cursors once, in order.
export function courseCursor(seen, value) {
  if (value === null || value === undefined) {
    return null;
  }
  if (typeof value !== 'string' || !value || value.length > 2048 || seen.has(value)) {
    throw new Error('Invalid course cursor');
  }
  seen.add(value);
  return value;
}

// This self-contained function runs in an isolated renderer world, only in the top frame.
// Same browser credentials and page-LMS check as the learner app. No cookies enter the shell.
async function readPage(pick, cursor, withTitles) {
  const id = localStorage.getItem('lms_open');
  if (!/^[\da-f-]{36}$/i.test(id)) {
    return null;
  }
  const items = [];
  const seen = new Set();
  const signal = AbortSignal.timeout(15000);
  const validPage = (rows) => Array.isArray(rows) && rows.length <= 500;
  let query = '';
  for (;;) {
    const response = await fetch('/learner-api/me/courses?lms=' + id + query, {
      cache: 'no-store',
      credentials: 'same-origin',
      mode: 'same-origin',
      redirect: 'error',
      headers: { accept: 'application/json' },
      signal,
    });
    if ([429, 503].includes(response.status)) {
      return { retryAfter: response.headers?.get('retry-after') };
    }
    if (response.status >= 500) {
      throw new Error('Unavailable');
    }
    if (!response.ok || localStorage.getItem('lms_open') !== id) {
      return null;
    }
    const { items: rows, nextCursor } = await response.json();
    if (!validPage(rows)) {
      return null;
    }
    items.push(...rows.map((row) => pick(row, withTitles)));
    if (!cursor(seen, nextCursor)) {
      return { id, items };
    }
    query = '&cursor=' + encodeURIComponent(nextCursor);
  }
}

// No supplied text is interpolated. Never call code in the LMS's own JavaScript world.
const script = '(' + readPage.toString() + ')(' + fields.toString() + ',' + courseCursor.toString();
const reminders = Object.freeze({ code: script + ',false)' });
const schedule = Object.freeze({ code: script + ',true)' });

export async function readCourses(page, origin, withTitles = false) {
  if (page.isDestroyed() || destination(origin, page.getURL()) !== 'inside') {
    return null;
  }
  const frame = page.mainFrame;
  const result = await page.executeJavaScriptInIsolatedWorld(1001, [
    withTitles ? schedule : reminders,
  ]);
  if (
    page.isDestroyed() ||
    frame !== page.mainFrame ||
    destination(origin, page.getURL()) !== 'inside'
  ) {
    return null;
  }
  if (result && 'retryAfter' in result) {
    throw Object.assign(new Error('Unavailable'), { retryAfter: result.retryAfter });
  }
  return result;
}
