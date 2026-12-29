import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import * as db from '@open-lms/db';
import { openPlayerWorld, type PlayerWorld } from '../../../scorm/__tests__/player-world.js';
import { COMPLETED, seat, start } from '../../__tests__/cmi5-world.js';

vi.mock('@open-lms/db', async (importOriginal) => {
  const real = await importOriginal<typeof db>();
  return { ...real, findCmi5CourseToJudge: vi.fn(real.findCmi5CourseToJudge) };
});
const reads = vi.mocked(db.findCmi5CourseToJudge);

let w: PlayerWorld;
beforeAll(async () => {
  w = await openPlayerWorld();
});
afterAll(() => w.close());
beforeEach(() => {
  reads.mockClear();
});

it('reads the course for statements that can complete it, and for no other request', async () => {
  const au = await start(w, await seat(w));
  const query = au.state('bookmark');
  const put = await au.send('put', 'activities/state', { query, body: { page: 2 } });
  expect(put.status).toBe(204);
  expect((await au.send('get', 'activities/state', { query })).body).toEqual({ page: 2 });
  expect(reads).not.toHaveBeenCalled();

  const begun = au.says('initialized');
  expect((await au.post(begun)).status).toBe(200);
  expect(reads).toHaveBeenCalledTimes(1);
  expect((await au.post(begun)).status).toBe(200);
  expect((await au.post(au.sawPage(), au.sawPage())).status).toBe(200);
  expect(reads).toHaveBeenCalledTimes(1);
  expect((await au.post(au.sawPage(), au.says('completed', COMPLETED))).status).toBe(200);
  expect(reads).toHaveBeenCalledTimes(2);
});
