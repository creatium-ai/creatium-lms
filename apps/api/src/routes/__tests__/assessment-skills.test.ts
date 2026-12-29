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

it.each(['link', 'lti'])(
  'keeps a %s assessment selection through library and course saves',
  async (kind) => {
    const data =
      kind === 'link'
        ? { url: 'https://example.test/quiz' }
        : { toolId: (await seedLtiTool(w.db, w.org)).id };
    const content = { kind, ...data, activity: 'assessment', skillIds: [skillId] };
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
  },
);

it('refuses to attach a skill from another company', async () => {
  const id = await seedSkill(w.db, w.otherOrg, 'Accuracy');
  const content = {
    kind: 'link',
    url: 'https://example.test/quiz',
    activity: 'assessment',
    skillIds: [id],
  };
  const res = await author.call('post', '/library-items', { title: 'Unknown', content });
  expect(res.status).toBe(404);
});
