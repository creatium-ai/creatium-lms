import { findPage, schema } from '@open-lms/db';
import { PAGE_ITEM, seedItem } from '@open-lms/db/testing';
import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest';
import type * as CourseNowModule from '../../draft-courses/course-now.js';
import { openWaitingWorld, type WaitingWorld } from './world.js';

const simulated = vi.hoisted(() => ({ scormItem: '' }));

// This stack cannot store a package with pageId. Simulate the outline shape supported on main.
vi.mock('../../draft-courses/course-now.js', async (load) => {
  const real = await load<typeof CourseNowModule>();
  return {
    ...real,
    readCourseNow: async (...args: Parameters<typeof real.readCourseNow>) => {
      const now = await real.readCourseNow(...args);
      for (const { items } of now.outline.modules) {
        const item = items.find(({ id }) => id === simulated.scormItem);
        if (item) {
          item.kind = 'scorm';
          item.completionRule = 'content_reports';
        }
      }
      return now;
    },
  };
});

let w: WaitingWorld;
beforeAll(async () => {
  w = await openWaitingWorld();
});
afterEach(() => {
  simulated.scormItem = '';
});
afterAll(() => w?.close());

/** Two lessons share one page. Only the second one is subsequently read back as SCORM. */
async function proposal() {
  const { courseId, second, pageId, pictureId } = await w.live();
  const module = { id: second, courseId, organisationId: w.org };
  const shared = await seedItem(w.db, module, 0, { ...PAGE_ITEM, pageId });
  const author = await w.assistantOf();
  const person = await w.personOf();
  const { body, text } = await author.call('update_page_lesson', {
    courseId,
    pageId,
    pageRevision: 1,
    from: 0,
    nextBlock: null,
    markdown: `Proposed words\n\n![](picture:${pictureId})`,
  });
  expect(body.waiting, text).toBeDefined();
  const { id } = body.waiting as { id: string };
  const items = () =>
    w.db
      .select({ id: schema.courseItems.id, pageId: schema.courseItems.pageId })
      .from(schema.courseItems)
      .where(eq(schema.courseItems.courseId, courseId))
      .orderBy(schema.courseItems.id);
  return { id, courseId, pageId, shared, person, items };
}

it('refuses the whole proposal if just one shared page reference has become SCORM', async () => {
  const { id, courseId, pageId, shared, person, items } = await proposal();
  const before = await items();
  expect(before.filter((item) => item.pageId === pageId)).toHaveLength(2);
  const pages = () => w.db.$count(schema.lessonPages, eq(schema.lessonPages.organisationId, w.org));
  const pageCount = await pages();
  simulated.scormItem = shared;

  expect.soft(await person.waiting(courseId)).toMatchObject([{ id, shown: null }]);
  const result = await person.decide('apply', courseId, id);
  expect(result.status).toBe(409);
  expect(result.body.error.code).toBe('conflict');
  expect(await person.waiting(courseId)).toMatchObject([{ id, shown: null }]);
  expect(await items()).toEqual(before);
  expect(await pages()).toBe(pageCount);
});

it('still shows and applies a proposal when every item is a plain page', async () => {
  const { id, courseId, pageId, person, items } = await proposal();
  const [waiting] = await person.waiting(courseId);
  expect(waiting).toMatchObject({ id, shown: { after: { page: expect.any(Object) } } });
  expect((await person.decide('apply', courseId, id)).status).toBe(200);
  const saved = (await items()).flatMap((item) => (item.pageId === null ? [] : [item.pageId]));
  expect(saved).toHaveLength(2);
  expect(saved).not.toContain(pageId);
  expect(new Set(saved).size).toBe(2);
  const docs = await Promise.all(saved.map((id) => findPage(w.db, w.org, id)));
  expect(docs).toMatchObject(
    saved.map((id) => ({ id, revision: 1, doc: waiting.shown?.after.page })),
  );
});
