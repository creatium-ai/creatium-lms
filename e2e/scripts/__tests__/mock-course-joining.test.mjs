import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { Readable } from 'node:stream';
import { test } from 'node:test';
import { answerCatalog } from '../../mock-api/catalog.ts';
import { COURSES } from '../../mock-api/courses-data.ts';
import { answerTeamRequests } from '../../mock-api/team-requests.ts';

const COURSE = `/courses/${COURSES.link}`;
const MINE = `/me/catalog/${COURSES.link}`;

async function call(who, method, pathname, body, serve = answerCatalog) {
  const req = Readable.from(body ? [Buffer.from(JSON.stringify(body))] : []);
  req.headers = { authorization: `Bearer ${who}` };
  req.method = method;
  let answer;
  const res = { writeHead: (status) => (answer = { status }), end: (sent) => (answer.body = sent) };
  await serve(req, res, { pathname });
  return answer.body ? JSON.parse(answer.body) : answer;
}

const rules = (admin, askFirst, places) =>
  call(admin, 'PUT', `${COURSE}/join-rules`, {
    askFirst,
    places,
    was: { askFirst: false, places: null },
  });
const offer = (admin) => call(admin, 'PUT', `${COURSE}/catalog`, { enabled: true, was: false });
const requests = (admin) => call(admin, 'GET', `${COURSE}/join-requests`);

test('a request waits for an admin, who lets the learner in', async () => {
  const [admin, learner] = ['admin~ask', 'new-learner~ask'];
  await offer(admin);
  await rules(admin, true, null);
  assert.deepEqual(await call(learner, 'PUT', MINE), { status: 'requested' });
  const { total, people } = (await requests(admin)).requests;
  assert.equal(total, 1);
  const answer = { ids: [people[0].id], from: 'requests', approve: true };
  const done = await call(admin, 'POST', `${COURSE}/join-requests/answer`, answer);
  assert.deepEqual(done, { enrolled: 1, waitlisted: 0, declined: 0, gone: 0 });
  assert.deepEqual(await call(learner, 'PUT', MINE), { status: 'already_enrolled' });
});

test('who comes to a full course waits, can leave, and gets the next place', async () => {
  const [admin, first, second] = ['admin~full', 'new-learner~full', 'video-learner~full'];
  await offer(admin);
  await rules(admin, false, 1);
  assert.deepEqual(await call(first, 'PUT', MINE), { status: 'joined' });
  assert.deepEqual(await call(second, 'PUT', MINE), { status: 'waitlisted' });
  assert.deepEqual(await call(second, 'DELETE', MINE), { status: 'taken_back', join: 'waitlist' });
  await call(second, 'PUT', MINE);
  assert.equal((await rules(admin, false, 2)).taken, 2);
  assert.equal((await requests(admin)).waitlist.total, 0);
  assert.deepEqual(await call(second, 'PUT', MINE), { status: 'already_enrolled' });
});

test('a direct manager answers the request, once an admin says so', async () => {
  const [admin, boss, learner] = ['it-admin~team', 'learner~team', 'new-learner~team'];
  const team = (who, method, path, body) => call(who, method, path, body, answerTeamRequests);
  const waiting = async (who) => (await team(who, 'GET', '/me/team-requests')).requests;
  await offer(admin);
  await rules(admin, true, null);
  await call(learner, 'PUT', MINE);
  assert.deepEqual(await waiting(boss), []);
  const on = { managersAnswer: true };
  assert.deepEqual(await team(admin, 'PUT', '/admin/course-requests', on), on);
  assert.equal((await requests(admin)).requests.people[0].manager, 'Li Wei');
  assert.deepEqual(await waiting('video-learner~team'), []);
  const [{ id, name }] = await waiting(boss);
  assert.equal(name, 'Sam Osei');
  const answer = `/me/team-requests/${id}/answer`;
  const done = await team(boss, 'POST', answer, { approve: true });
  assert.deepEqual(done, { status: 'enrolled' });
  assert.deepEqual(await waiting(boss), []);
  assert.deepEqual(await call(learner, 'PUT', MINE), { status: 'already_enrolled' });
});
