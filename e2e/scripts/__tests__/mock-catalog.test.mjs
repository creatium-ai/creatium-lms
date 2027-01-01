import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { Readable } from 'node:stream';
import { test } from 'node:test';
import { URL } from 'node:url';
import { answerCatalog, catalogMenu } from '../../mock-api/catalog.ts';
import { COURSES } from '../../mock-api/courses-data.ts';
import { readCourse } from '../../mock-api/learning.ts';
import { sessionFor } from '../../mock-api/sessions.ts';

const learner = 'new-learner~catalog';

async function list(enabled, course = COURSES.link) {
  const body = JSON.stringify({ enabled, was: !enabled });
  const req = Readable.from([Buffer.from(body)]);
  req.headers = { authorization: 'Bearer admin~catalog' };
  req.method = 'PUT';
  const res = { writeHead: (status) => assert.equal(status, 200), end() {} };
  await answerCatalog(req, res, { pathname: `/courses/${course}/catalog` });
}

test('the menu follows the courses listed by this learner’s admin', async () => {
  assert.deepEqual(catalogMenu(learner), {});
  await list(true);
  assert.deepEqual(catalogMenu(learner), { hasCatalog: true });
  assert.deepEqual(catalogMenu('new-learner~other'), {});
  await list(false);
  assert.deepEqual(catalogMenu(learner), {});
});

async function offers(query, status = 200) {
  const req = { method: 'GET', headers: { authorization: `Bearer ${learner}` } };
  let answer;
  const res = {
    writeHead: (code) => assert.equal(code, status),
    end: (body) => (answer = JSON.parse(body)),
  };
  await answerCatalog(req, res, new URL(`http://mock.test/me/catalog${query}`));
  return answer;
}

test('the courses to join come a page at a time, by title', async () => {
  const listed = Object.values(COURSES);
  for (const id of listed) {
    await list(true, id);
  }
  const all = await offers('');
  assert.ok(all.items.length > 1);
  assert.equal(all.nextCursor, null);
  assert.ok(!('description' in all.items[0]));
  const first = await offers('?limit=1');
  assert.deepEqual(first.items, all.items.slice(0, 1));
  const rest = await offers(`?limit=100&cursor=${first.nextCursor}`);
  assert.deepEqual(rest.items, all.items.slice(1));
  await offers('?limit=0', 400);
  for (const id of listed) {
    await list(false, id);
  }
});

async function join(status) {
  const req = { method: 'PUT', headers: { authorization: `Bearer ${learner}` } };
  let answer;
  const res = {
    writeHead: (code) => assert.equal(code, status),
    end: (body) => (answer = JSON.parse(body)),
  };
  await answerCatalog(req, res, { pathname: `/me/catalog/${COURSES.link}` });
  return answer;
}

test('a stale offer keeps the existing due date and cannot restore access', async () => {
  await list(true);
  assert.deepEqual(await join(200), { status: 'joined' });
  const session = sessionFor(learner);
  const [row] = session.enrolments;
  const dueAt = '2099-05-14T23:59:59.000Z';
  row.dueAt = dueAt;
  assert.deepEqual(await join(200), { status: 'already_enrolled' });
  assert.equal(readCourse(session, COURSES.link).body.dueAt, dueAt);
  row.endsAt = '2020-01-01T00:00:00.000Z';
  await join(404);
  row.endsAt = null;
  row.removed = true;
  await join(404);
  await list(false);
});

async function call(token, method, pathname, body) {
  const req = Readable.from([Buffer.from(JSON.stringify(body ?? {}))]);
  req.headers = { authorization: `Bearer ${token}` };
  req.method = method;
  const answer = {};
  const res = {
    writeHead: (status) => (answer.status = status),
    end: (text) => (answer.body = JSON.parse(text)),
  };
  await answerCatalog(req, res, { pathname });
  return answer;
}

test('a code for a course that asks first makes a request', async () => {
  const [admin, person] = ['admin~asks', 'new-learner~asks'];
  const course = `/courses/${COURSES.link}`;
  const code = { until: null, listed: true };
  const edit = { enabled: false, was: false, code };
  const made = await call(admin, 'PUT', `${course}/catalog`, edit);
  const was = { askFirst: false, places: null };
  await call(admin, 'PUT', `${course}/join-rules`, { ...was, askFirst: true, was });
  const typed = { code: made.body.code.text };
  const asked = await call(person, 'POST', '/me/catalog/code', typed);
  assert.deepEqual(asked.body, { status: 'requested', courseId: COURSES.link });
  const back = await call(person, 'DELETE', `/me/catalog/${COURSES.link}`);
  assert.deepEqual(back.body, { status: 'taken_back', needsCode: true });
});

test('a code opens its own course until there is another one', async () => {
  const [admin, person] = ['admin~codes', 'new-learner~codes'];
  const setting = `/courses/${COURSES.link}/catalog`;
  const join = (code) => call(person, 'POST', '/me/catalog/code', { code });
  const code = { until: null, listed: false };
  const first = await call(admin, 'PUT', setting, { enabled: false, was: false, code });
  const was = first.body.code.text;
  assert.deepEqual(catalogMenu(person), { hasCatalog: true });
  const second = await call(admin, 'POST', `${setting}/code`, { was });
  const now = second.body.code.text;
  assert.notEqual(now, was);
  assert.equal((await join(was)).status, 404);
  const typed = `${now.slice(0, 4).toLowerCase()} ${now.slice(4)}`;
  assert.deepEqual(await join(typed), {
    status: 200,
    body: { status: 'joined', courseId: COURSES.link },
  });
});
