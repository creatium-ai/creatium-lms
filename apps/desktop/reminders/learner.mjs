/* global localStorage, fetch, AbortSignal */
import { destination } from '../address.mjs';

// Keep titles, descriptions, covers and other course content out of the main process.
function fields(row) {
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
    course: { id: row.course?.id },
  };
}

// This self-contained function runs in an isolated renderer world, only in the top frame.
// Same browser credentials and page-LMS check as the learner app. No cookies enter the shell.
async function readPage(pick) {
  const id = localStorage.getItem('lms_open');
  if (!/^[\da-f-]{36}$/i.test(id)) {
    return null;
  }
  const items = [];
  const signal = AbortSignal.timeout(15000);
  const temporarilyDown = (status) => status >= 500 || status === 429;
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
    if (temporarilyDown(response.status)) {
      throw new Error('Unavailable');
    }
    if (!response.ok || localStorage.getItem('lms_open') !== id) {
      return null;
    }
    const { items: rows, nextCursor } = await response.json();
    if (!validPage(rows)) {
      return null;
    }
    items.push(...rows.map(pick));
    if (!nextCursor) {
      return { id, items };
    }
    query = '&cursor=' + encodeURIComponent(nextCursor);
  }
  throw new Error('Too many pages');
}

// No supplied text is interpolated. Never call code in the LMS's own JavaScript world.
const query = Object.freeze({ code: '(' + readPage.toString() + ')(' + fields.toString() + ')' });

export async function readCourses(page, origin) {
  if (page.isDestroyed() || destination(origin, page.getURL()) !== 'inside') {
    return null;
  }
  const frame = page.mainFrame;
  const result = await page.executeJavaScriptInIsolatedWorld(1001, [query]);
  if (
    page.isDestroyed() ||
    frame !== page.mainFrame ||
    destination(origin, page.getURL()) !== 'inside'
  ) {
    return null;
  }
  return result;
}
