import { afterAll, beforeAll, expect, it } from 'vitest';
import { LessonAddons, MyCourse, MyItem } from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import { openToolWorld, startedLearner, type ToolWorld } from './launched-learner.js';

const HOST = 'tool.example.test';
const ICON = 'data:image/png;base64,bWFkZSB1cA==';
const hosts = [HOST];
const SEEN = { name: 'Made-up quiz', maker: 'A maker' };
let w: ToolWorld;
beforeAll(async () => {
  w = await openToolWorld({ installMode: 'connected', addonHosts: hosts });
});
afterAll(() => w.close());

const firstLesson = (body: unknown): MyItem =>
  MyItem.parse((body as { modules: { items: unknown[] }[] }).modules[0]?.items[0]);

it('is a kind of lesson for authors, and learners see who makes it', async () => {
  const byHand = await startedLearner(w);
  const { toolId, courseId, learner } = await startedLearner(w, { name: SEEN.name });
  await w.db.insert(schema.ltiAddons).values({
    ...{ toolId, organisationId: w.org, domain: HOST, hosts: [HOST], maker: SEEN.maker },
    ...{ icon: ICON, asked: { fields: [], roster: 'off', events: [] } },
  });
  const author = await w.actor(['author']);
  const kinds = async () =>
    LessonAddons.parse((await author.call('get', '/lesson-addons')).body).items;
  expect(await kinds()).toEqual([{ ...SEEN, toolId, icon: ICON }]);

  const course = (await learner.call('get', `/me/courses/${courseId}`)).body;
  expect(MyCourse.parse(course).course.addon).toEqual(SEEN);
  const outline = (await learner.call('get', `/me/courses/${courseId}/outline`)).body;
  expect(firstLesson(outline).addon).toEqual(SEEN);
  const preview = (await author.call('get', `/courses/${courseId}/preview/outline`)).body;
  expect(firstLesson(preview).addon).toEqual(SEEN);

  const other = await byHand.learner.call('get', `/me/courses/${byHand.courseId}`);
  expect(MyCourse.parse(other.body).course).not.toHaveProperty('addon');

  // Its lessons keep their name while it is stopped, and no new one is offered.
  hosts.splice(0);
  expect(await kinds()).toEqual([{ ...SEEN, toolId, icon: ICON, isStopped: true }]);
});

it('is not told to somebody who makes no courses', async () => {
  const learner = await w.actor();
  expect((await learner.call('get', '/lesson-addons')).status).toBe(403);
});
