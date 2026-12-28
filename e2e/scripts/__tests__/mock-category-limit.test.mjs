// The mock API lets a company have as many course categories as the real one.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { URL } from 'node:url';
import { answerCourses } from '../../mock-api/admin-courses.ts';
import { categoriesToFill, categoryRefused } from '../../mock-api/category-limit.ts';

const full = (more = []) =>
  [...categoriesToFill([]), ...more].map((category, n) => ({ id: `course-${n}`, category }));

test('one more category is refused, and one in use is not', () => {
  const courses = full();
  assert.equal(categoryRefused(courses, 'New')?.status, 409);
  assert.equal(categoryRefused(courses, 'subject 7'), null);
  assert.equal(categoryRefused(courses.slice(1), 'New'), null);
});

test('the last course of a category may take a new name with it', () => {
  const courses = full();
  assert.equal(categoryRefused(courses, 'New', courses[0]), null);
});

test('a course that leaves others behind in its category may not', () => {
  const courses = full(['Subject 1']);
  assert.equal(categoryRefused(courses, 'New', courses[0])?.status, 409);
});

/** The mock's courses on a port of their own, asked as one admin. */
async function withCourses(run) {
  const server = createServer(
    (req, res) => void answerCourses(req, res, new URL(req.url, 'http://mock')),
  );
  await new Promise((done) => server.listen(0, done));
  const headers = { authorization: 'Bearer admin~limit', 'content-type': 'application/json' };
  const post = async (path, body) => {
    const url = `http://localhost:${server.address().port}${path}`;
    const res = await globalThis.fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
    });
    return { status: res.status, body: await res.json() };
  };
  try {
    await post('/__courses/control?token=admin~limit', { op: 'fill_categories' });
    await run(post);
  } finally {
    server.close();
  }
}

test('a try sent again with a new category is answered, and does not count it', () =>
  withCourses(async (post) => {
    const send = (category, key) => post('/courses', { title: 'New', category, key });
    const refused = await send('One too many', 'first');
    assert.equal(refused.body.error.code, 'company_categories_limit');
    const made = await send('Subject 1', 'first');

    const again = await send('One too many', 'first');

    assert.equal(again.status, 201);
    assert.equal(again.body.id, made.body.id);
    assert.equal(again.body.category, 'Subject 1');
  }));
