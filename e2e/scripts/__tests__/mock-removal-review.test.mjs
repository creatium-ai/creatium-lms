import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { after, before, test } from 'node:test';
import { URL } from 'node:url';
import { answerCourses } from '../../mock-api/admin-courses.ts';
import { COURSES } from '../../mock-api/courses-data.ts';
import { FIXTURES } from '../../mock-api/people-data.ts';

let server;
let origin;
before(async () => {
  server = createServer((req, res) => answerCourses(req, res, new URL(req.url, origin)));
  await new Promise((ready) => server.listen(0, '127.0.0.1', ready));
  origin = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

test('removing and re-enrolling a learner invalidates the earlier roster review', async () => {
  const headers = { authorization: `Bearer admin~${randomUUID()}` };
  const call = (method, path) => globalThis.fetch(origin + path, { headers, method });
  const course = COURSES.watched;
  const person = FIXTURES.plain;
  const enrolment = `/courses/${course}/enrolments/${person}`;
  const row = async () => {
    const response = await call('GET', `/progress/courses/${course}/learners`);
    assert.equal(response.status, 200);
    const { items } = await response.json();
    return items.find(({ userId }) => userId === person);
  };

  const original = await row();
  assert.match(original.removalReview, /^[a-f0-9]{64}$/);
  assert.equal((await row()).removalReview, original.removalReview);
  const previous = `${enrolment}?review=${original.removalReview}`;
  assert.equal((await call('DELETE', previous)).status, 200);
  assert.equal((await call('DELETE', previous)).status, 200);
  assert.equal((await call('PUT', enrolment)).status, 200);

  const renewed = await row();
  assert.equal(renewed.enrolmentId, original.enrolmentId);
  assert.notEqual(renewed.removalReview, original.removalReview);
  assert.equal((await call('DELETE', `${enrolment}?review=wrong`)).status, 400);
  const stale = await call('DELETE', previous);
  assert.equal(stale.status, 409);
  assert.equal((await stale.json()).error.details[0].path, 'query.review');
  assert.equal((await row()).removedAt, null);
  assert.equal((await call('DELETE', `${enrolment}?review=${renewed.removalReview}`)).status, 200);
});

test('a manager who can only report does not receive removal reviews', async () => {
  const headers = { authorization: `Bearer manager~${randomUUID()}` };
  const response = await globalThis.fetch(
    `${origin}/progress/courses/${COURSES.watched}/learners`,
    {
      headers,
    },
  );
  assert.equal(response.status, 200);
  const { items } = await response.json();
  assert.ok(items.length > 0);
  assert.ok(items.every((item) => !Object.hasOwn(item, 'removalReview')));
});
