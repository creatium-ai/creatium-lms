import { Course, CourseModules, LibraryItem } from '@open-lms/contracts';
import { seedLtiTool, seedSkill } from '@open-lms/db/testing';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { ltiOptions } from '../../__tests__/lti-tool.js';
import { openWorld, type Actor, type World } from '../../__tests__/world.js';

let w: World;
let author: Actor;
let skillId: string;

beforeAll(async () => {
  w = await openWorld({ lti: ltiOptions() });
  author = await w.actor(['author']);
  skillId = await seedSkill(w.db, w.org, 'Writing');
  await seedSkill(w.db, w.otherOrg, 'Reading');
});
afterAll(() => w.close());

it('lets an author choose company skills without access to the admin list', async () => {
  expect((await author.call('get', '/skills')).status).toBe(403);
  const response = await author.call('get', '/assessment-skills?limit=100');
  expect(response.body).toEqual({ items: [{ id: skillId, name: 'Writing' }], nextCursor: null });
  const learner = await w.actor();
  expect((await learner.call('get', '/assessment-skills')).status).toBe(403);
});

it('refuses skills on assessment links in the library and in courses', async () => {
  const content = {
    kind: 'link',
    url: 'https://example.test/quiz',
    activity: 'assessment',
    skillIds: [skillId],
  };
  const item = { title: 'Quiz', content };
  const library = await author.call('post', '/library-items', item);
  const course = Course.parse((await author.call('post', '/courses', { title: 'Course' })).body);
  const modules = [{ title: 'Module', items: [item] }];
  const saved = await author.call('put', `/courses/${course.id}/modules`, { revision: 0, modules });
  const invalid = (path: string) => ({
    status: 400,
    body: { error: { code: 'validation_failed', details: [{ path }] } },
  });
  expect(library).toMatchObject(invalid('body.content.skillIds'));
  expect(saved).toMatchObject(invalid('body.modules.0.items.0.content.skillIds'));
});

it('keeps tool assessment skills through library and course saves', async () => {
  const toolId = (await seedLtiTool(w.db, w.org)).id;
  const content = { kind: 'lti', toolId, activity: 'assessment', skillIds: [skillId] };
  const item = { title: 'Quiz', content };
  const library = await author.call('post', '/library-items', item);
  expect(library.status, JSON.stringify(library.body)).toBe(201);
  expect(LibraryItem.parse(library.body).content).toMatchObject(content);
  const course = Course.parse((await author.call('post', '/courses', { title: 'Course' })).body);
  const path = `/courses/${course.id}/modules`;
  const modules = [{ title: 'Module', items: [item] }];
  const saved = await author.call('put', path, { revision: 0, modules });
  expect(saved.status, JSON.stringify(saved.body)).toBe(200);
  const read = await author.call('get', path);
  expect(CourseModules.parse(read.body).modules[0].items[0].content).toMatchObject(content);
});

it('keeps tool skills across keyed retries and edits', async () => {
  const toolId = (await seedLtiTool(w.db, w.org)).id;
  const content = {
    kind: 'lti',
    toolId,
    activity: 'assessment',
    url: 'https://example.test/start',
  };
  const item = {
    key: crypto.randomUUID(),
    title: 'Quiz',
    content: { ...content, skillIds: [skillId] },
  };
  const add = async () =>
    LibraryItem.parse((await author.call('post', '/library-items', item)).body);
  const first = await add();
  expect(first.content).toMatchObject(item.content);
  expect(await add()).toEqual(first);
  const path = '/library-items/' + first.id;
  const patch = async (body: object) =>
    LibraryItem.parse((await author.call('patch', path, body)).body);
  const renamed = await patch({ title: 'New quiz' });
  expect(renamed.content).toEqual(first.content);
  const changed = { ...content, url: 'https://example.test/next' };
  const edit = { seenUpdatedAt: renamed.updatedAt, content: changed };
  const saved = await patch(edit);
  expect(saved.content).toMatchObject({ ...changed, skillIds: [skillId] });
  expect(await patch(edit)).toEqual(saved);
  const next = await seedSkill(w.db, w.org);
  const updated = await patch({ content: { ...changed, skillIds: [next] } });
  expect(updated.content).toMatchObject({ skillIds: [next] });
  expect(await add()).toEqual(updated);
  const cleared = await patch({ content: { ...changed, skillIds: [] } });
  expect(cleared.content).not.toHaveProperty('skillIds');
  expect(await add()).toEqual(cleared);
});

it('reports a missing skill separately from a missing course', async () => {
  const course = Course.parse((await author.call('post', '/courses', { title: 'Course' })).body);
  const toolId = (await seedLtiTool(w.db, w.org)).id;
  const content = { kind: 'lti', toolId, activity: 'assessment', skillIds: [crypto.randomUUID()] };
  const modules = [{ title: 'Module', items: [{ title: 'Quiz', content }] }];
  const res = await author.call('put', `/courses/${course.id}/modules`, { revision: 0, modules });
  expect(res.status).toBe(409);
  expect(res.body).toMatchObject({ error: { code: 'conflict', details: [{ path: 'skillIds' }] } });
});

it('refuses to attach a skill from another company', async () => {
  const id = await seedSkill(w.db, w.otherOrg, 'Accuracy');
  const content = {
    kind: 'lti',
    toolId: (await seedLtiTool(w.db, w.org)).id,
    activity: 'assessment',
    skillIds: [id],
  };
  const res = await author.call('post', '/library-items', { title: 'Unknown', content });
  expect(res.status).toBe(404);
});
