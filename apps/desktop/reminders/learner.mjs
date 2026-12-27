/* global localStorage, fetch, AbortSignal */
import { destination } from '../address.mjs';

// Only the schedule asks for titles. Reminders never need course content.
function fields(row, withTitles) {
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
        ? { title: row.course.title.slice(0, 160) }
        : {}),
    },
  };
}

// This self-contained function runs in an isolated renderer world, only in the top frame.
// Same browser credentials and page-LMS check as the learner app. No cookies enter the shell.
async function readPage(pick, withTitles) {
  const id = localStorage.getItem('lms_open');
  if (!/^[\da-f-]{36}$/i.test(id)) {
    return null;
  }
  const items = [];
  const signal = AbortSignal.timeout(15000);
  const validPage = (rows) => Array.isArray(rows) && rows.length <= 500;
  let query = '';
  for (let page = 0; page < 50; page += 1) {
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
    if (!nextCursor) {
      return { id, items };
    }
    query = '&cursor=' + encodeURIComponent(nextCursor);
  }
  throw new Error('Too many pages');
}

// No supplied text is interpolated. Never call code in the LMS's own JavaScript world.
const script = '(' + readPage.toString() + ')(' + fields.toString();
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
