import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { LINK_CONTENT, seedCourse, stored, unnamed } from '../../../__tests__/course-seeds.js';
import { seedLibraryItem } from '../../../__tests__/library-seeds.js';
import {
  ltiPolicy,
  seedLtiLearner,
  seedLtiTool,
  TOOL_VALUES,
} from '../../../__tests__/lti-seeds.js';
import { toolItem } from '../../../__tests__/module-seeds.js';
import { seedActor } from '../../../__tests__/people.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../../__tests__/test-db.js';
import { removeLtiTool } from '../../../lti/tools.js';
import * as schema from '../../../schema.js';
import { setPublished } from '../../authoring.js';
import { deleteCourse } from '../../delete.js';
import { restoreCourse } from '../../restore.js';
import { findCourseModules, saveCourseModules, type SentModule } from '../index.js';

const { courseItems } = schema;
const EMPTY = { published: false, kind: null, contentUrl: null, completionRule: null };
const ADDRESS = 'https://tool.example.test/launch?activity=5';

let t: OpenTestDb;
let org: string;
let toolId: string;

beforeAll(async () => {
  t = await openTestDb();
  org = await seedOrganisation(t.db);
  toolId = await aTool();
});

afterAll(async () => {
  await t.close();
});

const aTool = async (organisationId = org) => (await seedLtiTool(t.db, organisationId)).id;
const draft = () => seedCourse(t.db, org, EMPTY);
const save = (courseId: string, items: SentModule['items'], revision = 0, id?: string) =>
  saveCourseModules(
    t.db,
    { id: null, organisationId: org, requestId: null },
    { courseId, revision, modules: [{ id, title: 'One', items }] },
  );
const itemsOf = (courseId: string) =>
  t.db
    .select()
    .from(courseItems)
    .where(eq(courseItems.courseId, courseId))
    .orderBy(courseItems.position);

const lesson = (ltiToolId: string, contentUrl = ADDRESS) => ({
  title: 'Practice',
  description: null,
  content: { kind: 'lti', contentUrl, completionRule: 'tool_reports', ltiToolId } as const,
});
const page = { title: 'Read', description: null, content: LINK_CONTENT };

async function removeTool(id: string): Promise<void> {
  const admin = await seedActor(t.db, org, 'it_admin');
  expect(await removeLtiTool(t.db, admin, ltiPolicy, id)).toBe('removed');
}

async function removedTool(): Promise<string> {
  const id = await aTool();
  await removeTool(id);
  return id;
}

/** A course with one tool lesson, saved once. */
async function withLesson(ltiToolId = toolId) {
  const courseId = await draft();
  expect(await save(courseId, [lesson(ltiToolId)])).toMatchObject({ status: 'saved' });
  const [item] = await itemsOf(courseId);
  return { courseId, item };
}

describe('a lesson that opens an outside tool', () => {
  it('is kept with its tool and its address, and read back with them', async () => {
    const { courseId, item } = await withLesson();
    const kept = { kind: 'lti', ltiToolId: toolId, contentUrl: ADDRESS };
    expect(item).toMatchObject({ ...kept, completionRule: 'tool_reports' });
    const read = await findCourseModules(t.db, org, courseId);
    expect(read).toMatchObject({ canChange: true, modules: [{ items: [kept] }] });
  });

  it('opens the address of the tool itself when it has none of its own', async () => {
    const courseId = await draft();
    await save(courseId, [lesson(toolId, '')]);
    expect(await itemsOf(courseId)).toMatchObject([{ contentUrl: TOOL_VALUES.targetLinkUri }]);
  });

  it('can be there twice with the same tool', async () => {
    const courseId = await draft();
    expect(await save(courseId, [lesson(toolId), lesson(toolId)])).toMatchObject({
      status: 'saved',
      counts: { itemsAdded: 2 },
    });
  });

  it('keeps its tool when only its title changes, and when it is sent as it was', async () => {
    const { courseId, item } = await withLesson();
    const renamed = { id: item.id, title: 'Again', description: null };
    await save(courseId, [renamed], 1, item.moduleId ?? undefined);
    expect(await itemsOf(courseId)).toMatchObject([{ title: 'Again', ltiToolId: toolId }]);
    const asItWas = { ...lesson(toolId), ...renamed };
    const same = await save(courseId, [asItWas], 2, item.moduleId ?? undefined);
    expect(same).toMatchObject({ status: 'saved', counts: null });
  });

  it('can be given another tool, which is a change', async () => {
    const { courseId, item } = await withLesson();
    const other = await aTool();
    const changed = await save(courseId, [{ ...lesson(other), id: item.id }], 1);
    expect(changed).toMatchObject({ status: 'saved', counts: { itemsChanged: 1 } });
    expect(await itemsOf(courseId)).toMatchObject([{ id: item.id, ltiToolId: other }]);
  });

  it('becomes a web page without its tool', async () => {
    const { courseId, item } = await withLesson();
    await save(courseId, [{ ...page, id: item.id }], 1);
    expect(await itemsOf(courseId)).toMatchObject([{ kind: 'link', ltiToolId: null }]);
  });
});

describe('a tool that is not there', () => {
  it.each([
    ['was removed', removedTool],
    ['is of another organisation', async () => aTool(await seedOrganisation(t.db))],
    ['was never registered', () => Promise.resolve(crypto.randomUUID())],
  ])('is refused when it %s: nothing is saved, and the place is named', async (_, tool) => {
    const courseId = await draft();
    const result = await save(courseId, [page, lesson(await tool())]);
    expect(result).toEqual({ status: 'no_such_tool', at: { module: 0, item: 1 } });
    expect(await itemsOf(courseId)).toEqual([]);
    expect((await stored.course(t.db, courseId)).modulesRevision).toBe(0);
  });
});

describe('a course with a tool lesson', () => {
  it('can be published, and a published course can get one', async () => {
    const { courseId } = await withLesson();
    const published = await setPublished(t.db, unnamed(org), courseId, true);
    expect(published).toMatchObject({ status: 'updated', course: { published: true } });

    const open = await draft();
    await save(open, [page]);
    await setPublished(t.db, unnamed(org), open, true);
    expect(await save(open, [page, lesson(toolId)], 1)).toMatchObject({ status: 'saved' });
  });
});

describe('a course that was deleted while the tool of a lesson was removed', () => {
  it('comes back, and is published once that lesson is out', async () => {
    const ofItsOwn = await aTool();
    const courseId = await draft();
    await save(courseId, [page, lesson(ofItsOwn)]);
    const [first, second] = await itemsOf(courseId);
    await deleteCourse(t.db, unnamed(org), courseId);
    await removeTool(ofItsOwn);
    expect(await restoreCourse(t.db, unnamed(org), courseId)).toMatchObject({ status: 'restored' });

    const publish = () => setPublished(t.db, unnamed(org), courseId, true);
    const item = { id: second.id, title: second.title };
    expect(await publish()).toEqual({ status: 'tool_removed', item });
    const kept = { ...page, id: first.id };
    const moduleId = first.moduleId ?? undefined;
    const asItWas = [kept, { ...lesson(ofItsOwn), id: second.id }];
    expect(await save(courseId, asItWas, 1, moduleId)).toMatchObject({ status: 'no_such_tool' });
    expect(await save(courseId, [kept], 1, moduleId)).toMatchObject({ status: 'saved' });
    expect(await publish()).toMatchObject({ status: 'updated', course: { published: true } });
  });
});

describe('what is said of a course that comes back without the tools of its lessons', () => {
  /** A course with a lesson for each title and one to read, deleted before their tool is removed. */
  async function backWithout(titles: string[]) {
    const [kept, gone] = [toolId, await aTool()];
    const courseId = await draft();
    const lessons = titles.map((title) => ({ ...lesson(gone), title }));
    await save(courseId, [page, { ...lesson(kept), title: 'Still there' }, ...lessons]);
    await deleteCourse(t.db, unnamed(org), courseId);
    await removeTool(gone);
    return restoreCourse(t.db, unnamed(org), courseId);
  }

  it.each([
    [['Practice'], { titles: ['Practice'], count: 1 }],
    [['Practice', 'Quiz', 'Drill'], { titles: ['Practice', 'Quiz', 'Drill'], count: 3 }],
    [['One', 'Two', 'Three', 'Four', 'Five'], { titles: ['One', 'Two', 'Three'], count: 5 }],
  ])('names the first three, in their order, and how many there are: %j', async (titles, told) => {
    const back = await backWithout(titles);
    // It is not empty: that is said of a course that is a tool as a whole.
    expect(back).toMatchObject({ toolRemoved: false, lessonsWithoutTool: told });
  });

  it('says nothing when every tool is there', async () => {
    expect(await backWithout([])).not.toHaveProperty('lessonsWithoutTool');
  });
});

describe('a course that is a tool as a whole', () => {
  it('is not divided into modules, also when nobody started it', async () => {
    const { courseId } = await seedLtiLearner(t.db, org);
    const before = await stored.course(t.db, courseId);
    expect(await findCourseModules(t.db, org, courseId)).toMatchObject({ canChange: false });
    expect(await save(courseId, [page])).toEqual({ status: 'not_an_item' });
    expect(await stored.course(t.db, courseId)).toEqual(before);
  });
});

describe('the address a tool lesson opens at', () => {
  const HTTP = 'http://tool.example.test/launch';
  const refused = { status: 'tool_not_openable', at: { module: 0, item: 1 } };

  it('has to be https, whether it is its own, its tool’s or from the library', async () => {
    const plain = (await seedLtiTool(t.db, org, { targetLinkUri: HTTP })).id;
    const libraryItemId = await seedLibraryItem(t.db, org, {
      ...toolItem(toolId),
      contentUrl: HTTP,
    });
    for (const item of [lesson(toolId, HTTP), lesson(plain, ''), { libraryItemId }]) {
      const courseId = await draft();
      expect(await save(courseId, [page, item])).toEqual(refused);
      expect(await itemsOf(courseId)).toEqual([]);
    }
  });

  it('may be another one where the install says so', async () => {
    const courseId = await draft();
    const modules = [{ title: 'One', items: [lesson(toolId, HTTP)] }];
    const saved = { courseId, revision: 0, modules, mayOpenAt: () => true };
    const result = await saveCourseModules(t.db, unnamed(org), saved);
    expect(result).toMatchObject({ status: 'saved' });
  });
});

describe('a tool lesson from the library', () => {
  it('is copied with its tool, and is no longer the one from there with another tool', async () => {
    const libraryItemId = await seedLibraryItem(t.db, org, toolItem(toolId));
    const courseId = await draft();
    await save(courseId, [{ libraryItemId }]);
    const [item] = await itemsOf(courseId);
    const { contentUrl } = toolItem(toolId);
    expect(item).toMatchObject({ kind: 'lti', ltiToolId: toolId, contentUrl, libraryItemId });

    await save(courseId, [{ ...lesson(await aTool(), contentUrl), id: item.id }], 1);
    expect(await itemsOf(courseId)).toMatchObject([{ libraryItemId: null }]);
  });
});
