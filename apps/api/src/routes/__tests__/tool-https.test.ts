import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Course, CourseModules, ErrorBody, LibraryItem } from '@open-lms/contracts';
import { seedLtiTool } from '@open-lms/db/testing';
import { ltiOptions } from '../../__tests__/lti-tool.js';
import { openWorld, type Actor, type World } from '../../__tests__/world.js';

// One install whose setting changes: http tools were allowed once, and are not any more.
const lti = ltiOptions();
const allowHttp = (allowHttpTools: boolean) => {
  if (lti.settings.ok) {
    lti.settings.settings.allowHttpTools = allowHttpTools;
  }
};
const whileAllowed = async <T>(act: () => Promise<T>): Promise<T> => {
  allowHttp(true);
  const done = await act();
  allowHttp(false);
  return done;
};

const HTTP = 'http://tool.example.test/launch';
const page = { title: 'Read', content: { kind: 'link', url: 'https://example.test/' } };

let w: World;
let author: Actor;
let httpsTool: string;
let httpTool: string;

beforeAll(async () => {
  w = await openWorld({ lti });
  author = await w.actor(['author']);
  httpsTool = (await seedLtiTool(w.db, w.org)).id;
  httpTool = (await seedLtiTool(w.db, w.org, { targetLinkUri: HTTP })).id;
});
beforeEach(() => allowHttp(false));
afterAll(async () => {
  await w.close();
});

const opens = (toolId: string, url?: string) => ({ kind: 'lti', toolId, url });
const lesson = (toolId: string, url?: string) => ({
  title: 'Practice',
  content: opens(toolId, url),
});
const newCourse = async () =>
  Course.parse((await author.call('post', '/courses', { title: 'Safety' })).body).id;
const pathOf = (courseId: string) => `/courses/${courseId}/modules`;
const save = (courseId: string, items: object[], revision = 0) =>
  author.call('put', pathOf(courseId), { revision, modules: [{ title: 'One', items }] });
const readBack = async (courseId: string) =>
  CourseModules.parse((await author.call('get', pathOf(courseId))).body);
const libraryItem = async (toolId: string, url?: string) => {
  const res = await author.call('post', '/library-items', lesson(toolId, url));
  return LibraryItem.parse(res.body).id;
};

function expectRefusedAt(res: Awaited<ReturnType<Actor['call']>>, path: string) {
  const { error } = ErrorBody.parse(res.body);
  expect([res.status, error.code]).toEqual([400, 'validation_failed']);
  expect(error.details).toMatchObject([{ path }]);
}

describe.each([
  ['an http address of its own', () => libraryItem(httpsTool, HTTP)],
  ['the http address of its tool', () => libraryItem(httpTool)],
])('a library item from when http was allowed, with %s', (_, add) => {
  it('is copied while http is allowed', async () => {
    const libraryItemId = await whileAllowed(add);
    const res = await whileAllowed(async () => save(await newCourse(), [{ libraryItemId }]));
    expect(res.status).toBe(200);
  });

  it('is not copied once it is not, and the answer names the lesson', async () => {
    const libraryItemId = await whileAllowed(add);
    const id = await newCourse();
    expectRefusedAt(await save(id, [page, { libraryItemId }]), 'modules.0.items.1.libraryItemId');
    expect(await readBack(id)).toMatchObject({ revision: 0, modules: [] });
  });

  it('is not copied after it was archived and restored either', async () => {
    const libraryItemId = await whileAllowed(add);
    await author.call('post', `/library-items/${libraryItemId}/archive`);
    const restored = await author.call('post', `/library-items/${libraryItemId}/restore`);
    expect(restored.status).toBe(200);
    const res = await save(await newCourse(), [{ libraryItemId }]);
    expectRefusedAt(res, 'modules.0.items.0.libraryItemId');
  });
});

describe('what is in a course from when http was allowed', () => {
  it('stays when something else is changed, and is refused when it is sent again', async () => {
    const id = await newCourse();
    await whileAllowed(() => save(id, [lesson(httpsTool, HTTP)]));
    const { modules, revision } = await readBack(id);
    const [kept] = modules[0].items;
    const renamed = await save(id, [{ id: kept.id, title: 'Renamed' }, page], revision);
    expect(renamed.status).toBe(200);
    const again = { id: kept.id, ...lesson(httpsTool, HTTP) };
    expectRefusedAt(await save(id, [again, page], revision + 1), 'modules.0.items.0.content.url');
  });

  it('does so as a whole course that opens a tool does', async () => {
    const content = opens(httpsTool, HTTP);
    const body = { title: 'All in the tool', content };
    const added = await whileAllowed(() => author.call('post', '/courses', body));
    const at = `/courses/${Course.parse(added.body).id}`;
    expect((await author.call('patch', at, { title: 'Renamed' })).status).toBe(200);
    expectRefusedAt(await author.call('patch', at, { content }), 'content.url');
  });
});
