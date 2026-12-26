import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { hideItem, seedInModules } from '../../__tests__/course-item-seeds.js';
import { seedCourse, unnamed } from '../../__tests__/course-seeds.js';
import { seedLibraryItem } from '../../__tests__/library-seeds.js';
import { ltiPolicy, seedLtiTool, toolRow } from '../../__tests__/lti-seeds.js';
import { LINK_ITEM, seedItem, seedModule, toolItem } from '../../__tests__/module-seeds.js';
import { auditAbout, seedActor } from '../../__tests__/people.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../__tests__/test-db.js';
import { NO_CONTENT } from '../../courses/content-values.js';
import { deleteCourse } from '../../courses/delete.js';
import { addLibraryItem, setLibraryItemArchived, updateLibraryItem } from '../../library/index.js';
import { courses, libraryItems } from '../../schema.js';
import { removeLtiTool } from '../tools.js';

let t: OpenTestDb;
let org: string;
let toolId: string;

beforeAll(async () => {
  t = await openTestDb();
  org = await seedOrganisation(t.db);
});

afterAll(async () => {
  await t.close();
});

const aTool = async (organisationId = org) => (await seedLtiTool(t.db, organisationId)).id;

beforeEach(async () => {
  toolId = await aTool();
});

const remove = async (id = toolId) =>
  removeLtiTool(t.db, await seedActor(t.db, org, 'it_admin'), ltiPolicy, id);
const inLibrary = () => seedLibraryItem(t.db, org, toolItem(toolId));
const archive = (id: string, archived = true) =>
  setLibraryItemArchived(t.db, unnamed(org), id, archived);
const libraryItem = async (id: string) =>
  (await t.db.select().from(libraryItems).where(eq(libraryItems.id, id)))[0];

const content = (ltiToolId: string, contentUrl = '') =>
  ({ kind: 'lti', contentUrl, completionRule: 'tool_reports', ltiToolId }) as const;
const add = (ltiToolId: string) =>
  addLibraryItem(t.db, unnamed(org), {
    title: 'Practice',
    description: null,
    content: content(ltiToolId),
    thumbnailUrl: null,
  });

describe('removing a tool that is in use', () => {
  it('is refused for a lesson, and counts a course with two of them once', async () => {
    await seedInModules(t.db, org, [toolItem(toolId), toolItem(toolId)]);
    expect(await remove()).toEqual({ courses: 1, libraryItems: 0 });
    expect((await toolRow(t.db, toolId)).removedAt).toBeNull();
    expect(await auditAbout(t.db, toolId)).toEqual([]);
  });

  it('counts whole courses, courses with a lesson, and what the library offers', async () => {
    const { courseId } = await seedInModules(t.db, org, [toolItem(toolId), LINK_ITEM]);
    const whole = await seedInModules(t.db, org, []);
    const { contentUrl } = toolItem(toolId);
    await t.db
      .update(courses)
      .set({ hasModules: false, ...content(toolId, contentUrl) })
      .where(eq(courses.id, whole.courseId));
    expect(whole.courseId).not.toBe(courseId);
    await inLibrary();
    expect(await remove()).toEqual({ courses: 2, libraryItems: 1 });
  });

  it('is not held up by a lesson that was taken out, or an item that was put away', async () => {
    const { items } = await seedInModules(t.db, org, [toolItem(toolId)]);
    const id = await inLibrary();
    expect(await remove()).toEqual({ courses: 1, libraryItems: 1 });
    await hideItem(t.db, items[0]);
    expect(await remove()).toEqual({ courses: 0, libraryItems: 1 });
    await archive(id);
    expect(await remove()).toBe('removed');
  });
});

describe('a tool that deleted courses use', () => {
  // Only a course that nobody was ever enrolled in can be deleted.
  const asLesson = async () => {
    const courseId = await seedCourse(t.db, org, { ...NO_CONTENT, published: false });
    const module = await seedModule(t.db, { organisationId: org, courseId });
    await seedItem(t.db, module, 0, toolItem(toolId));
    return courseId;
  };
  const asAWhole = () => seedCourse(t.db, org, toolItem(toolId));
  const deleteIt = async (id: string) =>
    expect(await deleteCourse(t.db, unnamed(org), id)).toBe('deleted');

  it.each([
    ['a lesson', asLesson],
    ['the whole course', asAWhole],
  ])('is held only by the active course, as %s', async (_, add) => {
    const [gone, active] = [await add(), await add()];
    expect(await remove()).toEqual({ courses: 2, libraryItems: 0 });
    await deleteIt(gone);
    expect(await remove()).toEqual({ courses: 1, libraryItems: 0 });
    await deleteIt(active);
    expect(await remove()).toBe('removed');
  });

  it('is still held by what the library offers', async () => {
    const courseId = await asLesson();
    await inLibrary();
    await deleteIt(courseId);
    expect(await remove()).toEqual({ courses: 0, libraryItems: 1 });
  });
});

describe('a library item that opens a tool', () => {
  it('is added with the tool’s own address when it has none', async () => {
    const { targetLinkUri } = await toolRow(t.db, toolId);
    expect(await add(toolId)).toMatchObject({ ltiToolId: toolId, contentUrl: targetLinkUri });
  });

  it('is changed to another tool, and back to a web page', async () => {
    const id = await inLibrary();
    const other = await aTool();
    const change = (values: Parameters<typeof updateLibraryItem>[3]) =>
      updateLibraryItem(t.db, unnamed(org), id, values);
    expect(await change({ content: content(other) })).toMatchObject({ ltiToolId: other });
    const { kind, contentUrl, completionRule } = LINK_ITEM;
    const link = { kind, contentUrl, completionRule };
    expect(await change({ content: link })).toMatchObject({ kind: 'link', ltiToolId: null });
  });

  it('cannot name a removed tool, or one of another organisation', async () => {
    const id = await inLibrary();
    const gone = await aTool();
    await remove(gone);
    const theirs = await aTool(await seedOrganisation(t.db));
    for (const tool of [gone, theirs]) {
      expect(await add(tool)).toBe('no_such_tool');
      const changed = await updateLibraryItem(t.db, unnamed(org), id, { content: content(tool) });
      expect(changed).toBe('no_such_tool');
    }
    expect(await libraryItem(id)).toMatchObject({ ltiToolId: toolId });
  });

  it('is not offered again once its tool is gone', async () => {
    const id = await inLibrary();
    await archive(id);
    await remove();
    expect(await archive(id, false)).toBe('no_such_tool');
    expect((await libraryItem(id)).archivedAt).toBeInstanceOf(Date);
    expect(await auditAbout(t.db, id)).toHaveLength(1);
  });

  it('is offered again while its tool is there', async () => {
    const id = await inLibrary();
    await archive(id);
    expect(await archive(id, false)).toMatchObject({ archivedAt: null });
  });
});
