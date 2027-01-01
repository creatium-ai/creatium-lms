import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { after, before, test } from 'node:test';
import { URL } from 'node:url';
import { LessonHistory } from '@open-lms/contracts';
import { answerCourses } from '../../mock-api/admin-courses.ts';
import { COURSES, PICTURED } from '../../mock-api/courses-data.ts';
import { FIXTURES } from '../../mock-api/people-data.ts';

let server;
let origin;
before(async () => {
  server = createServer((req, res) => answerCourses(req, res, new URL(req.url, origin)));
  await new Promise((ready) => server.listen(0, '127.0.0.1', ready));
  origin = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

function readAs(role) {
  const headers = { authorization: `Bearer ${role}~${randomUUID()}` };
  return (courseId, suffix = '') =>
    globalThis.fetch(`${origin}/progress/courses/${courseId}/learners${suffix}`, { headers });
}

test('the history of a single video has just its recorded dates', async () => {
  const read = readAs('admin');
  const response = await read(COURSES.watched, `/${FIXTURES.plain}/lessons`);
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.deepEqual(data, LessonHistory.parse(data));
  assert.deepEqual(data.items, [
    {
      ...PICTURED,
      mark: null,
      attempt: {
        startedAt: '2026-11-02T10:00:00.000Z',
        lastActivityAt: '2026-12-01T15:30:00.000Z',
        completedAt: null,
      },
    },
  ]);
});

test('unopened lessons have no dates, and history only covers visible enrollments', async () => {
  const admin = readAs('admin');
  const course = COURSES.crowded;
  const { items } = await (await admin(course)).json();
  const unopened = items.find((row) => !row.attempt && !row.completedAt);
  const path = `/${unopened.userId}/lessons`;
  const result = await (await admin(course, path)).json();
  assert.equal(LessonHistory.parse(result).items[0].attempt, null);
  assert.equal((await admin(course, `/${randomUUID()}/lessons`)).status, 404);
  assert.equal((await readAs('learner')(course, path)).status, 403);
  const manager = readAs('unit-manager');
  const mine = await (await manager(COURSES.watched)).json();
  const visible = `/${mine.items[0].userId}/lessons`;
  assert.equal((await manager(COURSES.watched, visible)).status, 200);
  assert.equal((await manager(COURSES.watched, `/${FIXTURES.plain}/lessons`)).status, 404);
});
