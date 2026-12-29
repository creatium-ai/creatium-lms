import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Course, CourseModules, ErrorBody, LtiToolChoices } from '@open-lms/contracts';
import {
  seedCourse,
  seedItem,
  seedLibraryItem,
  seedLtiTool,
  seedModule,
  toolItem,
} from '@open-lms/db/testing';
import { ltiSettings } from '../../lti/settings.js';
import { openWorld, type Actor, type World } from '../../__tests__/world.js';

// An install that had outside tools once: what they opened then is seeded here as it was stored.
const OFF = { settings: ltiSettings({}), installMode: 'internal-only' as const };
const LAUNCH = 'https://tool.example.test/launch';
const page = { title: 'Read', content: { kind: 'link', url: 'https://example.test/' } };

let w: World;
let author: Actor;
let toolId: string;

beforeAll(async () => {
  w = await openWorld({ lti: OFF });
  author = await w.actor(['author']);
  toolId = (await seedLtiTool(w.db, w.org)).id;
});
afterAll(async () => {
  await w.close();
});

const opens = (url?: string) => ({ kind: 'lti', toolId, url });
const newCourse = async () =>
  Course.parse((await author.call('post', '/courses', { title: 'Safety' })).body).id;
const save = (courseId: string, items: object[], revision = 0) =>
  author.call('put', `/courses/${courseId}/modules`, {
    revision,
    modules: [{ title: 'One', items }],
  });
const readBack = async (courseId: string) =>
  CourseModules.parse((await author.call('get', `/courses/${courseId}/modules`)).body);

function expectOffAt(res: Awaited<ReturnType<Actor['call']>>, path: string) {
  const { error } = ErrorBody.parse(res.body);
  expect([res.status, error.code]).toEqual([503, 'lti_unavailable']);
  expect(error.details).toMatchObject([{ path }]);
}

/** A draft whose one lesson opens the tool. */
async function draftWithTool() {
  const courseId = await seedCourse(w.db, w.org, {
    kind: null,
    contentUrl: null,
    completionRule: null,
    published: false,
  });
  const module = await seedModule(w.db, { organisationId: w.org, courseId });
  const lesson = await seedItem(w.db, module, 0, toolItem(toolId));
  return { courseId, lesson };
}

/** A course that is the tool as a whole. */
const wholeTool = () =>
  seedCourse(w.db, w.org, {
    kind: 'lti',
    ltiToolId: toolId,
    contentUrl: LAUNCH,
    completionRule: 'tool_reports',
  });

describe('the tools an author can choose from', () => {
  it('are said to be off, and still named for what is in a course', async () => {
    const { items, isOff } = LtiToolChoices.parse((await author.call('get', '/lti-tools')).body);
    expect(isOff).toBe(true);
    expect(items).toMatchObject([{ id: toolId }]);
  });
});

describe('a lesson that opens a tool', () => {
  it.each([
    ['at its own link', LAUNCH],
    ["at the tool's start page", undefined],
  ])('is not added %s, and the answer names it', async (_, url) => {
    const id = await newCourse();
    const res = await save(id, [page, { title: 'Practice', content: opens(url) }]);
    expectOffAt(res, 'modules.0.items.1.content.toolId');
    expect(await readBack(id)).toMatchObject({ revision: 0, modules: [] });
  });

  it('is not copied from the library either', async () => {
    const libraryItemId = await seedLibraryItem(w.db, w.org, toolItem(toolId));
    expectOffAt(
      await save(await newCourse(), [{ libraryItemId }]),
      'modules.0.items.0.libraryItemId',
    );
  });

  it('stays where it is, with a new name and with lessons beside it', async () => {
    const { courseId, lesson } = await draftWithTool();
    const { revision } = await readBack(courseId);
    const saved = await save(courseId, [{ id: lesson, title: 'Renamed' }, page], revision);
    expect(saved.status).toBe(200);
    expect((await readBack(courseId)).modules[0].items).toMatchObject([
      { title: 'Renamed', content: { kind: 'lti', toolId } },
      { title: 'Read' },
    ]);
  });

  it('is published with the draft it is in, as one from when http was allowed is', async () => {
    const { courseId } = await draftWithTool();
    expect((await author.call('post', `/courses/${courseId}/publish`)).status).toBe(200);
  });
});

describe('a course or a library item that is a tool', () => {
  it.each(['/courses', '/library-items'])('is not added to %s', async (path) => {
    expectOffAt(
      await author.call('post', path, { title: 'Call', content: opens() }),
      'content.toolId',
    );
  });

  it('is not what a library item can be changed into, and the item stays as it was', async () => {
    const at = `/library-items/${await seedLibraryItem(w.db, w.org)}`;
    const before = (await author.call('get', at)).body;
    expectOffAt(await author.call('patch', at, { content: opens(LAUNCH) }), 'content.toolId');
    expect((await author.call('get', at)).body).toEqual(before);
  });

  it('keeps its tool, and its other fields can be changed', async () => {
    const at = `/courses/${await wholeTool()}`;
    expect((await author.call('patch', at, { title: 'Renamed' })).status).toBe(200);
    expectOffAt(await author.call('patch', at, { content: opens(LAUNCH) }), 'content.toolId');
    const { title, content } = Course.parse((await author.call('get', at)).body);
    expect([title, content]).toMatchObject(['Renamed', { kind: 'lti', url: LAUNCH }]);
  });
});
