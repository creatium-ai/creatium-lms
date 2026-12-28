/* global AbortSignal, AbortController, URLSearchParams */
import { destination } from '../address.mjs';
import { courseCursor } from '../reminders/learner.mjs';

// This function runs only in the LMS main frame's isolated world. Keep credentials there.
function request(origin, scope) {
  if (scope.location.origin !== origin) {
    return null;
  }
  scope.search?.abort();
  const controller = new AbortController();
  scope.search = controller;
  const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(12000)]);
  const id = scope.localStorage.getItem('lms_open');
  const guid = (value) =>
    typeof value === 'string' && /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(value);
  if (!guid(id)) {
    return null;
  }
  async function read(path, params = {}) {
    const query = new URLSearchParams({ lms: id, ...params });
    const response = await scope.fetch('/learner-api/me/' + path + '?' + query, {
      cache: 'no-store',
      mode: 'same-origin',
      credentials: 'same-origin',
      redirect: 'error',
      headers: { accept: 'application/json' },
      signal,
    });
    if ([401, 403].includes(response.status)) {
      throw new Error('signed out');
    }
    if (!response.ok) {
      throw new Error('unavailable');
    }
    return response.json();
  }
  return { read, id, signal, guid };
}
function courseEntry({ course, attempt, itemCounts }) {
  const { id, title, coverPhoto } = course;
  return {
    course: { id, title, coverPhoto },
    attempt: { lastActivityAt: attempt?.lastActivityAt },
    itemCounts: Boolean(itemCounts),
  };
}
function library({ read, guid, signal }) {
  function allowed(row) {
    return (
      row.available === true &&
      !row.ended &&
      row.countedAs !== 'ended' &&
      (!row.endsAt || Date.parse(row.endsAt) > Date.now())
    );
  }
  async function courses() {
    const rows = [];
    const seen = new Set();
    let cursor;
    do {
      const page = await read('courses', cursor ? { cursor } : {});
      const visible = page.items.filter((row) => guid(row.course?.id) && allowed(row));
      rows.push(...visible.map(courseEntry));
      cursor = courseCursor(seen, page.nextCursor);
    } while (cursor && !signal.aborted);
    return rows;
  }
  const outlines = new Map();
  async function items(courseId) {
    const outline = await read('courses/' + courseId + '/outline');
    if (outline.courseId !== courseId || !allowed(outline)) {
      return [];
    }
    return outline.modules
      .flatMap((module) => module.items)
      .filter((item) => guid(item.id) && !item.opensAfter);
  }
  function openItems(courseId) {
    if (!outlines.has(courseId)) {
      outlines.set(courseId, items(courseId));
    }
    return outlines.get(courseId);
  }
  return { courses, openItems };
}
function entries({ openItems }) {
  const title = (value) => (typeof value === 'string' ? value.slice(0, 200) : '');
  function row({ course }, item, kind) {
    return {
      courseId: course.id,
      itemId: item && item.id !== course.id ? item.id : null,
      title: title(item?.title ?? course.title),
      course: title(course.title),
      kind,
      cover: title(course.coverPhoto),
    };
  }
  const recent = (a, b) =>
    Date.parse(b.attempt.lastActivityAt) - Date.parse(a.attempt.lastActivityAt);
  async function resume(rows) {
    for (const entry of rows.filter((r) => r.attempt?.lastActivityAt).sort(recent)) {
      if (!entry.itemCounts) {
        return row(entry, null, 'Continue');
      }
      const last = (await openItems(entry.course.id))
        .filter((item) => item.attempt?.lastActivityAt)
        .sort(recent)[0];
      if (last) {
        return row(entry, last, 'Continue');
      }
    }
  }
  async function lesson(hit, rows) {
    const entry = rows.find((r) => r.course.id === hit.courseId);
    if (!entry) {
      return null;
    }
    if (hit.itemId === null) {
      return row(entry, null, 'Course');
    }
    const item = (await openItems(hit.courseId)).find((i) => i.id === hit.itemId);
    return item && row(entry, item, 'Lesson');
  }
  return { title, row, resume, lesson };
}
async function results({ courses, read, words }, { title, row, resume, lesson }) {
  const [rows, hits] = await Promise.all([
    courses(),
    words.length >= 2 ? read('lesson-search', { q: words }) : { items: [] },
  ]);
  const matches = rows.filter(({ course }) =>
    title(course.title).toLowerCase().includes(words.toLowerCase()),
  );
  const [first, ...lessons] = await Promise.all([
    resume(rows),
    ...hits.items.map((hit) => lesson(hit, rows)),
  ]);
  const found = [...matches.map((entry) => row(entry, null, 'Course')), ...lessons].filter(Boolean);
  const unique = new Map(found.map((hit) => [hit.courseId + '/' + hit.itemId, hit]));
  return [first, ...unique.values()].filter(Boolean);
}
async function verify({ courseId, itemId }, { openItems, guid }) {
  if (!guid(courseId)) {
    return false;
  }
  const unlocked = await openItems(courseId);
  return itemId === null ? unlocked.length > 0 : unlocked.some((i) => i.id === itemId);
}
/** @param {{ origin: string, words?: string, selection?: { id: string, courseId: string, itemId: string | null } }} query */
export async function lookup({ origin, words, selection }, scope) {
  const client = request(origin, scope);
  if (!client || (selection && selection.id !== client.id)) {
    return null;
  }
  const { id, signal } = client;
  const lib = library(client);
  try {
    const rows = selection
      ? await verify(selection, { ...client, ...lib })
      : await results({ ...client, ...lib, words }, entries(lib));
    return scope.localStorage.getItem('lms_open') === id && !signal.aborted ? { id, rows } : null;
  } catch (error) {
    return error.message === 'signed out' ? null : { offline: true };
  }
}

function savedHome(data) {
  return data?.id && !data.signedOut ? { rows: [{ title: 'Open' }] } : null;
}

export async function search(site, words, selection) {
  if (!site?.win) {
    return savedHome(site?.saved?.data);
  }
  if (site.win.isDestroyed()) {
    return null;
  }
  const { win, origin } = site;
  const page = win.webContents;
  if (destination(origin, page.getURL()) !== 'inside') {
    return null;
  }
  const frame = page.mainFrame;
  const args = JSON.stringify({ origin, words, selection });
  const helpers = [request, courseCursor, courseEntry, library, entries, results, verify].join(
    '\n',
  );
  const code =
    '(async()=>{' + helpers + '\nreturn (' + lookup.toString() + ')(' + args + ',globalThis)})()';
  const result = await page
    .executeJavaScriptInIsolatedWorld(1002, [{ code }])
    .catch(() => ({ offline: true }));
  if (
    page.isDestroyed() ||
    frame !== page.mainFrame ||
    destination(origin, page.getURL()) !== 'inside'
  ) {
    return null;
  }
  return result;
}
