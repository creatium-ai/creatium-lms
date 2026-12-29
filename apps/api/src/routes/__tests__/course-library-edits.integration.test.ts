import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { CourseModules, LibraryItem } from '@open-lms/contracts';
import { launchItem } from '@open-lms/db';
import {
  openTestDb,
  seedCourse,
  seedCourseFile,
  seedInModules,
  seedOrganisation,
  seedPage,
  seedPerson,
  type OpenTestDb,
} from '@open-lms/db/testing';
import { PERSON } from '../../__tests__/test-app.js';
import { registerCourseModuleRoutes } from '../course-modules.js';
import { registerLibraryRoutes } from '../library.js';

const link = { kind: 'link', url: 'https://example.test/guide', completionRule: 'on_confirm' };
const practice = { ...link, activity: 'roleplay', openIn: 'frame', mayRecord: true };
const server = { kind: 'roleplay', url: 'https://example.test/', targetId: 'intro' };

let t: OpenTestDb;
let org: string;
let author: ReturnType<typeof asAuthor>;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());
beforeEach(async () => {
  org = await seedOrganisation(t.db);
  author = asAuthor(await seedPerson(t.db, org));
});

// Run the registered handlers with their request schemas, without opening a socket.
function asAuthor(id: string) {
  const route = vi.fn();
  const api = { route, routes: [], tools: [] };
  const noTools = (): never => {
    throw new Error('Unexpected tool launch');
  };
  registerLibraryRoutes(api, () => t.db, noTools);
  registerCourseModuleRoutes(api, () => t.db, noTools);
  const principal = {
    ...PERSON,
    organisationId: org,
    id,
    roles: ['author'],
    permissions: ['courses.manage'],
  };
  const call = async (method: string, path: string, params: object, sent?: object) => {
    const spec = route.mock.calls.find(([s]) => s.method === method && s.path === path)?.[0];
    const body = spec.body?.parse(sent);
    return spec.handler({
      principal,
      params: spec.params?.parse(params),
      body,
      requestId: crypto.randomUUID(),
      log: vi.fn(),
    });
  };
  const one = '/library-items/:libraryItemId';
  const modules = '/courses/:courseId/modules';
  return {
    add: async (body: object) => LibraryItem.parse(await call('post', '/library-items', {}, body)),
    change: async (libraryItemId: string, body: object) =>
      LibraryItem.parse(await call('patch', one, { libraryItemId }, body)),
    read: async (libraryItemId: string) =>
      LibraryItem.parse(await call('get', one, { libraryItemId })),
    course: async (courseId: string) =>
      CourseModules.parse(await call('get', modules, { courseId })),
    save: async (courseId: string, items: object[], revision = 0, moduleId?: string) => {
      const body = { revision, modules: [{ id: moduleId, title: 'Practice', items }] };
      return CourseModules.parse(await call('put', modules, { courseId }, body));
    },
  };
}

const draft = () =>
  seedCourse(t.db, org, {
    published: false,
    kind: null,
    contentUrl: null,
    completionRule: null,
  });

it('clears obsolete library instructions without clearing the picture or lesson', async () => {
  const thumbnailUrl = 'https://example.test/cover.png';
  const { id } = await author.add({
    title: 'Read',
    description: 'Old steps',
    content: link,
    thumbnailUrl,
  });
  await author.change(id, { description: '   ' });
  expect(await author.read(id)).toMatchObject({ description: null, thumbnailUrl, content: link });
});

it('changes the roleplay exercise even when the server address stays the same', async () => {
  const { id } = await author.add({ title: 'Call', content: server });
  const content = { ...server, targetId: 'follow-up' };
  await author.change(id, { content });
  expect((await author.read(id)).content).toEqual(content);
});

it('rejects a library replacement from another organization without renaming the original', async () => {
  const original = await author.add({ title: 'Guide', content: link });
  const { pageId } = await seedPage(t.db, await seedOrganisation(t.db));
  const change = { title: 'Replacement', content: { kind: 'page', pageId } };
  await expect(author.change(original.id, change)).rejects.toMatchObject({
    status: 404,
    code: 'not_found',
  });
  expect(await author.read(original.id)).toEqual(original);
});

it('lets the author suppress library instructions on one copy and inherit them on another', async () => {
  const { id: libraryItemId } = await author.add({
    title: 'Read',
    description: 'Read aloud',
    content: link,
  });
  const id = await draft();
  await author.save(id, [{ libraryItemId, description: '  ' }, { libraryItemId }]);
  const [module] = (await author.course(id)).modules;
  expect(module.items.map((item) => item.description)).toEqual([null, 'Read aloud']);
});

it('revokes recording on a copied lesson without revoking it on the library original', async () => {
  const { id: libraryItemId } = await author.add({ title: 'Call', content: practice });
  const courseId = await draft();
  const saved = await author.save(courseId, [{ libraryItemId }]);
  const { id, title, content } = saved.modules[0].items[0];
  expect(content).toEqual(practice);
  await author.save(
    courseId,
    [{ id, title, content: { ...practice, mayRecord: false } }],
    saved.revision,
    saved.modules[0].id,
  );
  const [module] = (await author.course(courseId)).modules;
  expect(module.items[0].content).toEqual({ ...link, activity: 'roleplay', openIn: 'frame' });
  expect(await author.read(libraryItemId)).toMatchObject({ content: practice, usedInCourses: 0 });
});

it('shows the replacement upload in the course editor even though the course cannot be divided', async () => {
  const id = await seedCourse(t.db, org, { published: false });
  await seedCourseFile(t.db, org, id);
  const file = await seedCourseFile(t.db, org, id);
  const course = await author.course(id);
  expect(course.canChange).toBe(false);
  expect(course.modules[0].items[0].content).toMatchObject({
    kind: 'video',
    url: null,
    file: { videoId: file.id, fileName: file.fileName, uploadedAt: file.readyAt!.toISOString() },
  });
});

it('keeps the entire live outline when one replacement page belongs to another organization', async () => {
  const { courseId, items } = await seedInModules(t.db, org, [{}, {}]);
  const before = await author.course(courseId);
  const { pageId } = await seedPage(t.db, await seedOrganisation(t.db));
  const changes = [
    { id: items[0], title: 'New name' },
    { id: items[1], title: 'Read', content: { kind: 'page', pageId } },
  ];
  await expect(author.save(courseId, changes)).rejects.toMatchObject({
    status: 404,
    code: 'not_found',
  });
  expect(await author.course(courseId)).toEqual(before);
});

it('reports a conflict and keeps the other lesson when a learner started the one being replaced', async () => {
  const who = await seedInModules(t.db, org, [{}, {}]);
  const [id] = who.items;
  const seen = await author.course(who.courseId);
  expect(await launchItem(t.db, { ...who, itemId: id })).toMatchObject({ status: 'launched' });
  const content = { kind: 'video', url: 'https://example.test/talk.mp4', durationSeconds: 60 };
  await expect(
    author.save(who.courseId, [{ id, title: 'Talk', content }], seen.revision),
  ).rejects.toMatchObject({
    status: 409,
    code: 'conflict',
  });
  const current = await author.course(who.courseId);
  expect(current.revision).toBe(seen.revision);
  expect(current.modules[0].items).toMatchObject([
    { id, started: true, content: { kind: 'link' } },
    { id: who.items[1], started: false },
  ]);
});
