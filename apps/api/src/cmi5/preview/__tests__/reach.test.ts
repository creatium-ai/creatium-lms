import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ItemLaunchResponse } from '@open-lms/contracts';
import { type PlayerWorld } from '../../../scorm/__tests__/player-world.js';
import {
  type Answered,
  askPreview,
  openPreviewWorld,
  rulesOf,
} from '../../../scorm/preview/__tests__/preview-world.js';
import { type Opened, openCourse, openedOf, seat, startOn } from '../../__tests__/cmi5-world.js';

let w: PlayerWorld;
beforeAll(async () => {
  w = await openPreviewWorld();
});
afterAll(() => w.close());

describe('what a browser lets a cmi5 package do in the preview', () => {
  async function answersOf(opened: Opened): Promise<Answered[]> {
    const { pathname, search } = opened.url;
    const file = await request(w.content).get(`${pathname}${search}`);
    const au = await startOn(w, opened);
    const query = au.state('LMS.LaunchData');
    const headers = { origin: 'https://elsewhere.example.org' };
    return [
      file,
      await au.send('get', 'activities/state', { query, headers }),
      await au.send('put', 'activities/state', { query: au.state('bookmark'), body: 'x' }),
      await au.post(au.says('initialized')),
      await au.send('get', 'about'),
      await au.send('get', 'activities/state', { query, headers: { authorization: '' } }),
    ];
  }

  it('is what it lets it do for a learner: the same headers on every answer', async () => {
    const at = await seat(w);
    const { body } = await askPreview(w, at.courseId);
    const inPreview = await answersOf(openedOf(ItemLaunchResponse.parse(body)));
    const forLearner = await answersOf(await openCourse(at));

    expect(inPreview.map(rulesOf)).toEqual(forLearner.map(rulesOf));
    expect(inPreview.map(({ status }) => status)).toEqual([200, 200, 204, 200, 200, 401]);
    for (const { headers } of inPreview) {
      expect(headers).not.toHaveProperty('set-cookie');
      expect(headers).not.toHaveProperty('access-control-allow-credentials');
    }
  });
});
