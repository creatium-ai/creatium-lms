import { ItemLaunchResponse, MyCourse, MyOutline, UploadedScormItem } from '@open-lms/contracts';
import { seedCourse, seedModule } from '@open-lms/db/testing';
import request from 'supertest';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { type Actor } from '../../__tests__/world.js';
import { cmi5Zip, COMPLETED, start } from '../../cmi5/__tests__/cmi5-world.js';
import { silentLog } from '../../http/request-context.js';
import {
  commit,
  sessionOf,
  SETTINGS,
  type PlayerWorld,
} from '../../scorm/__tests__/player-world.js';
import { createContentApp } from '../../scorm/content/app.js';
import { loadPlayerScript } from '../../scorm/content/player-script.js';
import { type CourseWorld, EMPTY, openCourseWorld, twoLessons } from './course-world.js';

let w: CourseWorld;
let author: Actor;
let receivingAdmin: Actor;
let player: Pick<PlayerWorld, 'content'>;

beforeAll(async () => {
  w = await openCourseWorld();
  author = await w.actor(['author']);
  receivingAdmin = await w.actor(['admin'], w.otherOrg);
  const content = createContentApp({
    db: w.db,
    store: w.media,
    settings: SETTINGS,
    player: await loadPlayerScript(),
    log: silentLog,
  });
  player = { content };
});
afterAll(() => w.close());

async function publishInAnotherCompany(source: string) {
  const archive = await w.download(author, source);
  const { course } = await w.bringIn(receivingAdmin, archive);
  const { id: courseId } = course;
  expect(await w.download(receivingAdmin, courseId)).toEqual(archive);
  expect((await receivingAdmin.call('post', `/courses/${courseId}/publish`)).status).toBe(200);
  const learner = await w.actor([], w.otherOrg);
  const enrolled = await receivingAdmin.call(
    'put',
    `/courses/${courseId}/enrolments/${learner.id}`,
  );
  expect(enrolled.status).toBe(200);
  return { courseId, learner };
}

it('launches the imported second SCO and completes only that lesson', async () => {
  const source = await seedCourse(w.db, w.org, EMPTY);
  const module = await seedModule(w.db, { organisationId: w.org, courseId: source }, 0, 'Practice');
  const upload = `/courses/${source}/modules/${module.id}/scorm-package`;
  const added = await author.upload(upload, twoLessons(), 'application/zip', 'post');
  expect(added.status).toBe(201);
  const { itemIds } = UploadedScormItem.parse(added.body);
  expect(itemIds).toHaveLength(2);

  const { courseId, learner } = await publishInAnotherCompany(source);
  const outlinePath = `/me/courses/${courseId}/outline`;
  const before = MyOutline.parse((await learner.call('get', outlinePath)).body);
  const [first, second] = before.modules.flatMap(({ items }) => items);
  expect(itemIds).not.toContain(first.id);
  expect(itemIds).not.toContain(second.id);

  const launched = await learner.call('post', `/me/courses/${courseId}/items/${second.id}/launch`);
  expect(launched.status).toBe(200);
  const { attempt, scorm } = ItemLaunchResponse.parse(launched.body);
  const { pathname: path, host } = new URL(scorm?.playerUrl ?? '');
  const played = { attemptId: attempt.attemptId, path, host, page: 0 };
  const session = await sessionOf(player, played);
  expect(session.status).toBe(200);
  expect(JSON.stringify(session.body)).toContain('two.html');
  const asset = await request(player.content).get(`${path}f/two.html`).set('host', host);
  expect([asset.status, asset.text]).toEqual([200, '<p>Two</p>']);
  const result = await commit(player, played, 0, { 'cmi.core.lesson_status': 'completed' });
  expect(result.status).toBe(200);

  const after = MyOutline.parse((await learner.call('get', outlinePath)).body);
  expect(after.itemCounts).toEqual({ total: 2, completed: 1 });
  expect(after.modules.flatMap(({ items }) => items)).toMatchObject([
    { id: first.id, state: 'not_started' },
    { id: second.id, state: 'completed' },
  ]);
});

it('completes an imported cmi5 course through xAPI and keeps the source private', async () => {
  const source = await seedCourse(w.db, w.org, EMPTY);
  const uploaded = await author.upload(`/courses/${source}/cmi5-package`, cmi5Zip());
  expect(uploaded.status).toBe(201);

  const seat = await publishInAnotherCompany(source);
  const au = await start(player, seat);
  const shown = await request(player.content).get(au.opened.url.pathname);
  expect(shown.status).toBe(200);
  expect(shown.text).toContain('Ladders');
  expect((await au.post(au.says('initialized'), au.says('completed', COMPLETED))).status).toBe(200);

  const { learner, courseId } = seat;
  const progress = MyCourse.parse((await learner.call('get', `/me/courses/${courseId}`)).body);
  expect(progress).toMatchObject({ state: 'completed', attempt: { progress: 1 } });
  expect(progress.completedAt).not.toBeNull();
  expect((await learner.call('post', `/me/courses/${source}/launch`)).status).toBe(404);
});
