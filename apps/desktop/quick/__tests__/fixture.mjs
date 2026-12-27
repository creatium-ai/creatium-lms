import { randomUUID } from 'node:crypto';
import { URL } from 'node:url';
import { createServer } from 'node:http';

export const company = randomUUID();
export const courseId = randomUUID();
export const itemId = randomUUID();
export const other = randomUUID();
const locked = randomUUID();
const second = randomUUID();
const attempt = { lastActivityAt: '2026-08-20T12:00:00Z' };
const course = { id: courseId, title: 'Fire safety basics', coverPhoto: 'two-people-plans' };
const next = { id: second, title: 'Staff handbook', coverPhoto: 'team-table' };
const courseList = [
  { course, available: true, attempt, itemCounts: { total: 3 } },
  { course: next, available: true, itemCounts: { total: 1 } },
  { course: { id: randomUUID(), title: 'Safety guide' }, ended: true, available: true },
];
const last = { id: itemId, title: 'Fire extinguishers', attempt };
const found = { id: other, title: 'Working safely' };
const gated = { id: locked, title: 'Safety review', opensAfter: last };
const lessons = [
  { courseId: second, itemId: other },
  { courseId, itemId: locked },
];

export function data(path) {
  if (path === 'courses') {
    return { items: courseList };
  }
  if (path === 'lesson-search') {
    return { items: lessons };
  }
  if (path === 'courses/' + courseId + '/outline') {
    return { courseId, available: true, modules: [{ items: [last, gated] }] };
  }
  if (path === 'courses/' + second + '/outline') {
    return { courseId: second, available: true, modules: [{ items: [found] }] };
  }
}

export function fixture(state) {
  return createServer((request, response) => {
    const url = new URL(request.url, 'http://localhost');
    if (url.pathname.startsWith('/learner-api/')) {
      if (state.offline) {
        return response.destroy();
      }
      if (
        state.signedOut ||
        url.searchParams.get('lms') !== company ||
        request.headers['sec-fetch-site'] !== 'same-origin'
      ) {
        return response.writeHead(401).end();
      }
      const body = data(url.pathname.slice('/learner-api/me/'.length));
      return response
        .writeHead(200, { 'Content-Type': 'application/json' })
        .end(JSON.stringify(body));
    }
    const title = url.pathname.endsWith(other) ? found.title : last.title;
    response
      .writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
      .end(
        '<title>Courses · Your LMS</title><script>localStorage.setItem("lms_open","' +
          company +
          '")</script><h1>' +
          title +
          '</h1>',
      );
  });
}
