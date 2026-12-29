import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  Course,
  CourseModules,
  ErrorBody,
  LibraryItem,
  LibraryList,
  RestoredCourse,
} from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import { seedLibraryItem, seedLtiTool, toolItem } from '@open-lms/db/testing';
import { ltiOptions } from '../../__tests__/lti-tool.js';
import { openWorld, type Actor, type World } from '../../__tests__/world.js';

const URL = 'https://tool.example.test/launch?activity=5';

let w: World;
let author: Actor;
let admin: Actor;
let toolId: string;

beforeAll(async () => {
  w = await openWorld({ lti: ltiOptions() });
  author = await w.actor(['author']);
  admin = await w.actor(['it_admin']);
  toolId = await aTool();
});

afterAll(async () => {
  await w.close();
});

const aTool = async (organisationId = w.org) => (await seedLtiTool(w.db, organisationId)).id;
const remove = (id: string) => admin.call('delete', `/admin/lti/tools/${id}`);

async function removedTool(): Promise<string> {
  const id = await aTool();
  expect((await remove(id)).status).toBe(204);
  return id;
}

/** From when http was allowed: every address of a tool is https now. */
async function plainTool(): Promise<string> {
  const id = await aTool();
  const targetLinkUri = 'http://tool.example.test/launch';
  await w.db.update(schema.ltiTools).set({ targetLinkUri }).where(eq(schema.ltiTools.id, id));
  return id;
}

const pathOf = (courseId: string) => `/courses/${courseId}/modules`;
const errorOf = (res: { body: unknown }) => ErrorBody.parse(res.body).error;
const newCourse = async () =>
  Course.parse((await author.call('post', '/courses', { title: 'Safety' })).body).id;

const lesson = (id: string, url?: string) => ({
  title: 'Practice',
  content: { kind: 'lti', toolId: id, url },
});
const page = { title: 'Read', content: { kind: 'link', url: 'https://example.test/' } };

const save = (by: Actor, courseId: string, ...items: object[]) =>
  by.call('put', pathOf(courseId), { revision: 0, modules: [{ title: 'One', items }] });

describe('a lesson that opens an outside tool', () => {
  it('is saved and read with its tool and address, or with the address of the tool', async () => {
    const id = await newCourse();
    const res = await save(author, id, lesson(toolId, URL), lesson(toolId));
    expect(res.status).toBe(200);
    const { modules } = CourseModules.parse((await author.call('get', pathOf(id))).body);
    expect(modules[0].items.map(({ content }) => content)).toEqual([
      { kind: 'lti', toolId, url: URL },
      { kind: 'lti', toolId, url: 'https://tool.example.test/launch' },
    ]);
  });

  it.each([
    ['a removed tool', removedTool],
    ['a tool of another organisation', () => aTool(w.otherOrg)],
  ])('is refused with %s, and says which lesson it is', async (_, tool) => {
    const id = await newCourse();
    const res = await save(author, id, page, lesson(await tool(), URL));
    expect(res.status).toBe(400);
    expect(errorOf(res)).toMatchObject({
      code: 'validation_failed',
      details: [{ path: 'modules.0.items.1.content.toolId' }],
    });
    const read = CourseModules.parse((await author.call('get', pathOf(id))).body);
    expect(read).toMatchObject({ revision: 0, modules: [] });
  });

  it('is refused at an http address, its own or that of its tool', async () => {
    const id = await newCourse();
    const own = await save(author, id, page, lesson(toolId, 'http://tool.example.test/launch'));
    expect(own.status).toBe(400);
    expect(errorOf(own).details).toMatchObject([{ path: 'modules.0.items.1.content.url' }]);
    const ofTool = await save(author, id, lesson(await plainTool()));
    expect(ofTool.status).toBe(400);
    expect(errorOf(ofTool).details).toMatchObject([{ path: 'modules.0.items.0.content.toolId' }]);
  });

  it('is only for those who manage courses', async () => {
    const id = await newCourse();
    const learner = await w.actor(['learner']);
    expect((await save(learner, id, lesson(toolId))).status).toBe(403);
    const elsewhere = await w.actor(['author'], w.otherOrg);
    expect((await save(elsewhere, id, lesson(toolId))).status).toBe(404);
  });

  it('can be published with its course', async () => {
    const id = await newCourse();
    await save(author, id, lesson(toolId));
    expect((await author.call('post', `/courses/${id}/publish`)).status).toBe(200);
  });
});

describe('a course that was deleted while a tool of it was removed', () => {
  it('says at once which lesson lost its tool, and again when it is published', async () => {
    const [id, tool] = [await newCourse(), await aTool()];
    const saved = CourseModules.parse((await save(author, id, page, lesson(tool))).body);
    const inUse = await remove(tool);
    expect(inUse.status).toBe(409);
    await author.call('delete', `/courses/${id}`);
    expect((await remove(tool)).status).toBe(204);
    const back = await author.call('post', `/deleted-courses/${id}/restore`);
    expect(RestoredCourse.parse(back.body)).toMatchObject({
      toolRemoved: false,
      lessonsWithoutTool: { titles: ['Practice'], count: 1 },
    });

    const res = await author.call('post', `/courses/${id}/publish`);
    expect(res.status).toBe(409);
    expect(errorOf(res)).toEqual({
      ...errorOf(res),
      code: 'item_not_openable',
      message: 'The outside tool of "Practice" was removed, so nobody could finish this course',
      details: [{ path: saved.modules[0].items[1].id, message: 'Practice' }],
    });
  });
});

describe('a library item that opens an outside tool', () => {
  const add = (id: string, url?: string) => author.call('post', '/library-items', lesson(id, url));

  it('is added and read with its tool', async () => {
    const res = await add(toolId, URL);
    expect(res.status).toBe(201);
    expect(LibraryItem.parse(res.body).content).toEqual({ kind: 'lti', toolId, url: URL });
  });

  it('is offered where a lesson is picked for a course', async () => {
    const { id } = LibraryItem.parse((await add(toolId, URL)).body);
    const res = await author.call('get', '/library-items?forCourse=true&kind=lti');
    expect(LibraryList.parse(res.body).items.map((item) => item.id)).toContain(id);
  });

  it('is refused with a tool that is not there, or at an http address', async () => {
    const gone = await removedTool();
    const added = LibraryItem.parse((await add(toolId, URL)).body);
    const change = { content: { kind: 'lti', toolId: gone, url: URL } };
    const refused = [
      [await add(gone, URL), 'content.toolId'],
      [await author.call('patch', `/library-items/${added.id}`, change), 'content.toolId'],
      [await add(toolId, 'http://tool.example.test/launch'), 'content.url'],
    ] as const;
    for (const [res, path] of refused) {
      expect(res.status).toBe(400);
      expect(errorOf(res).details).toMatchObject([{ path }]);
    }
  });

  it('is not offered again once its tool was removed', async () => {
    const id = await aTool();
    const item = await seedLibraryItem(w.db, w.org, { ...toolItem(id), archivedAt: new Date() });
    expect((await remove(id)).status).toBe(204);
    const res = await author.call('post', `/library-items/${item}/restore`);
    expect([res.status, errorOf(res).code]).toEqual([409, 'conflict']);
    expect(errorOf(res).message).toContain('tool');
  });
});

describe('removing a tool that is in use', () => {
  it('answers 409 and counts what opens it', async () => {
    const id = await aTool();
    await save(author, await newCourse(), lesson(id), lesson(id));
    const inUse = async () => {
      const res = await remove(id);
      expect([res.status, errorOf(res).code]).toEqual([409, 'conflict']);
      return errorOf(res).message;
    };
    expect(await inUse()).toBe('1 course opens this tool; change it first');
    await save(author, await newCourse(), lesson(id));
    await seedLibraryItem(w.db, w.org, toolItem(id));
    expect(await inUse()).toBe('2 courses and 1 library item open this tool; change them first');
  });
});
