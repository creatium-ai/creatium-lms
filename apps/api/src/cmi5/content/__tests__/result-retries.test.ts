import { afterAll, beforeAll, expect, it } from 'vitest';
import { ErrorBody, MyCourse } from '@open-lms/contracts';
import { openPlayerWorld, type PlayerWorld } from '../../../scorm/__tests__/player-world.js';
import { COMPLETED, PASSED, seat, type Seat, start } from '../../__tests__/cmi5-world.js';

let w: PlayerWorld;

beforeAll(async () => {
  w = await openPlayerWorld();
});
afterAll(() => w.close());

async function stateOf({ learner, courseId }: Seat) {
  const res = await learner.call('get', `/me/courses/${courseId}`);
  return MyCourse.parse(res.body).state;
}

it('acknowledges the whole retry in order when only the completion is new', async () => {
  const at = await seat(w);
  const au = await start(w, at);
  const first = au.says('initialized');
  expect((await au.post(first)).status).toBe(200);
  const done = au.says('completed', COMPLETED);
  const retry = await au.post(first, done);
  expect(retry.status).toBe(200);
  expect(retry.body).toEqual([first.id, done.id]);
  expect(await stateOf(at)).toBe('completed');
});

it('points to the bad result in the original batch even after a saved statement', async () => {
  const at = await seat(w);
  const au = await start(w, at);
  const first = au.says('initialized');
  expect((await au.post(first)).status).toBe(200);
  const done = au.says('completed', COMPLETED);
  const bad = au.says('passed', { ...PASSED, success: false });
  const refused = await au.post(first, done, bad);
  expect(refused.status).toBe(400);
  expect(ErrorBody.parse(refused.body).error.details?.[0]).toMatchObject({
    path: 'statements[2]',
    message: expect.stringContaining('success-mismatch'),
  });
  expect(await stateOf(at)).toBe('in_progress');
  expect((await au.post(first, done, au.says('passed', PASSED))).status).toBe(200);
  expect(await stateOf(at)).toBe('completed');
});

it('opens an optional unit in review after a pass even if the browser never sent termination', async () => {
  const at = await seat(w, { attributes: 'moveOn="NotApplicable"' });
  const au = await start(w, at);
  expect((await au.post(au.says('initialized'), au.says('passed', PASSED))).status).toBe(200);
  expect(await stateOf(at)).toBe('completed');
  const again = await start(w, at);
  const data = await again.send('get', 'activities/state', {
    query: again.state('LMS.LaunchData'),
  });
  expect(data.body).toMatchObject({ launchMode: 'Review' });
});

it('credits an optional unit immediately on completion without a pass or termination', async () => {
  const at = await seat(w, { attributes: 'moveOn="NotApplicable"' });
  const au = await start(w, at);
  const result = await au.post(au.says('initialized'), au.says('completed', COMPLETED));
  expect(result.status).toBe(200);
  expect(await stateOf(at)).toBe('completed');
});
