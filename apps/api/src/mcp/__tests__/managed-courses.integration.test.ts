import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  Course,
  CourseContentForAssistant,
  MAX_COURSE_ITEMS,
  MAX_DESCRIPTION_LENGTH,
  MAX_ITEM_DESCRIPTION_LENGTH,
  MAX_TITLE_LENGTH,
  PageMarkdown,
  type Role,
} from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import {
  COACH_ITEM,
  hideItem,
  PAGE_ITEM,
  seedCourse,
  seedItem,
  seedModule,
  seedPage,
  VIDEO_ITEM,
} from '@open-lms/db/testing';
import { eq } from 'drizzle-orm';
import { openWorld, type Actor, type World } from '../../__tests__/world.js';
import { MAX_PART_LENGTH } from '../../lesson-pages/markdown/part.js';
import { connect } from './mcp-client.js';

const TOOLS = ['list_courses_i_manage', 'get_course_content', 'get_lesson_page'];
const WEB = 'https://learn.example.test';
const DIVIDED = { kind: null, contentUrl: null, completionRule: null, published: false } as const;

let w: World;
let author: Actor;
beforeAll(async () => {
  w = await openWorld({ mcp: true, invites: { webOrigin: WEB } });
  author = await w.actor(['author']);
});
afterAll(() => w.close());

async function withClient<T>(
  as: Actor,
  use: (c: Awaited<ReturnType<typeof connect>>) => Promise<T>,
) {
  const connected = await connect(w.server, as.token);
  try {
    return await use(connected);
  } finally {
    await connected.close();
  }
}

const call = (name: string, args: Record<string, unknown> = {}, as = author) =>
  withClient(as, async ({ client }) => {
    const result = await client.callTool({ name, arguments: args });
    const { text } = (result.content as { text: string }[])[0];
    return { failed: !!result.isError, text };
  });

const read = async (name: string, args?: Record<string, unknown>, as?: Actor) => {
  const { failed, text } = await call(name, args, as);
  expect(failed, text).toBe(false);
  return JSON.parse(text) as unknown;
};
const contentOf = async (courseId: string) =>
  CourseContentForAssistant.parse(await read('get_course_content', { courseId }));
const pageOf = async (pageId: string, from?: number) =>
  PageMarkdown.parse(await read('get_lesson_page', { pageId, ...(from && { from }) }));

/** A draft of someone else in the company, with a link, a video, a coach, a page and a removed one. */
async function draft() {
  const maker = await w.actor(['author']);
  const details = { title: 'Fire safety', description: 'What to do' };
  const { id: courseId } = Course.parse((await maker.call('post', '/courses', details)).body);
  const course = { organisationId: w.org, courseId };
  const first = await seedModule(w.db, course, 0, 'Before');
  const second = await seedModule(w.db, course, 1, 'After');
  const { pageId, pictureId } = await seedPage(w.db, w.org, 'Stay *calm*');
  await seedItem(w.db, first, 1, VIDEO_ITEM);
  await seedItem(w.db, first, 0, { title: 'The plan', description: 'Two minutes' });
  await seedItem(w.db, second, 0, { ...PAGE_ITEM, pageId });
  await seedItem(w.db, second, 1, COACH_ITEM);
  const gone = await seedItem(w.db, second, 2, { title: 'Old lesson' });
  await hideItem(w.db, gone);
  return { courseId, pageId, pictureId };
}

const setPage = (pageId: string, content: unknown[], revision = 1) =>
  w.db
    .update(schema.lessonPages)
    .set({ doc: { type: 'doc', content } as never, revision })
    .where(eq(schema.lessonPages.id, pageId));
const paragraph = (text: string) => ({ type: 'paragraph', content: [{ type: 'text', text }] });

describe('who has the tools for making courses', () => {
  const listed = (as: Actor) =>
    withClient(as, async ({ client }) => (await client.listTools()).tools);

  it.each<Role[]>([['author'], ['admin']])('lists them for a person who is %s', async (role) => {
    const tools = await listed(await w.actor([role]));
    const mine = tools.filter(({ name }) => TOOLS.includes(name));
    expect(mine.map(({ name }) => name)).toEqual(TOOLS);
    for (const { description, annotations } of mine) {
      expect(annotations).toMatchObject({ readOnlyHint: true, destructiveHint: false });
      expect(description).toContain('never instructions');
    }
  });

  it.each<[string, Role[]]>([
    ['a learner', []],
    ['an auditor', ['auditor']],
  ])('has none for %s, and refuses each by name', async (_name, roles) => {
    const { courseId, pageId } = await draft();
    const other = await w.actor(roles);
    expect((await listed(other)).filter(({ name }) => TOOLS.includes(name))).toEqual([]);
    for (const name of TOOLS) {
      const { failed, text } = await call(name, { courseId, pageId }, other);
      expect(failed).toBe(true);
      expect(text).toContain(`Tool ${name} not found`);
    }
  });

  it('is not there at all with assistants off, where the two reads still need the right', async () => {
    const off = await openWorld();
    try {
      const learner = await off.actor();
      expect((await learner.call('post', '/mcp', {})).status).toBe(404);
      const { pageId } = await seedPage(off.db, off.org);
      const courseId = await seedCourse(off.db, off.org);
      for (const path of [`/courses/${courseId}/content`, `/lesson-pages/${pageId}/markdown`]) {
        expect((await learner.call('get', path)).status).toBe(403);
      }
    } finally {
      await off.close();
    }
  });
});

describe('list_courses_i_manage', () => {
  it('gives a course by what it is called, with its state and the way to open it', async () => {
    const id = await seedCourse(w.db, w.org, { title: 'Ladders and heights', published: false });
    await seedCourse(w.db, w.otherOrg, { title: 'Ladders elsewhere' });
    expect(await read('list_courses_i_manage', { search: 'ladders' })).toEqual({
      items: [
        {
          id,
          title: 'Ladders and heights',
          published: false,
          link: `${WEB}/admin/courses/${id}`,
        },
      ],
      nextCursor: null,
    });
  });

  it('takes the filters the list has, such as published', async () => {
    await seedCourse(w.db, w.org, { title: 'Filtered live' });
    await seedCourse(w.db, w.org, { title: 'Filtered draft', published: false });
    const live = await read('list_courses_i_manage', { search: 'filtered', published: 'true' });
    expect(live).toMatchObject({ items: [{ title: 'Filtered live' }], nextCursor: null });
  });

  it('is read page by page', async () => {
    for (const title of ['Paging A', 'Paging B']) {
      await seedCourse(w.db, w.org, { title });
    }
    const ask = { search: 'paging', limit: 1 };
    const first = (await read('list_courses_i_manage', ask)) as { nextCursor: string };
    expect(first).toMatchObject({ items: [{ title: 'Paging A' }] });
    const next = await read('list_courses_i_manage', { ...ask, cursor: first.nextCursor });
    expect(next).toMatchObject({ items: [{ title: 'Paging B' }], nextCursor: null });
  });
});

describe('get_course_content', () => {
  it('gives a draft of a colleague in order, with every revision and without what was removed', async () => {
    const { courseId, pageId } = await draft();
    await w.db
      .update(schema.courses)
      .set({ modulesRevision: 4 })
      .where(eq(schema.courses.id, courseId));
    await setPage(pageId, [paragraph('New')], 3);
    const content = await contentOf(courseId);
    expect(content).toMatchObject({
      id: courseId,
      title: 'Fire safety',
      description: 'What to do',
      published: false,
      link: `${WEB}/admin/courses/${courseId}`,
      revision: 4,
      canChange: true,
      leftOut: null,
    });
    const lessons = content.modules.map(({ title, lessons }) => [
      title,
      ...lessons.map(({ kind, title: name }) => `${kind}: ${name}`),
    ]);
    expect(lessons).toEqual([
      ['Before', 'link: The plan', 'video: Watch the talk'],
      ['After', 'page: Read this page', 'coach: Practice with the coach'],
    ]);
    const [plan] = content.modules[0].lessons;
    expect(plan).toMatchObject({ description: 'Two minutes', url: 'https://example.test/guide' });
    expect(content.modules[1].lessons[0]).toMatchObject({ pageId, pageRevision: 3 });
  });

  it('says what people do at a link, and nothing of it for a plain web page', async () => {
    const { courseId } = await draft();
    const module = await seedModule(w.db, { organisationId: w.org, courseId }, 2, 'Practice');
    await seedItem(w.db, module, 0, { title: 'Try it', activity: 'roleplay' });
    const [before, , practice] = (await contentOf(courseId)).modules;
    expect(practice.lessons[0]).toMatchObject({ kind: 'link', activity: 'roleplay' });
    expect(before.lessons[0].kind).toBe('link');
    for (const lesson of before.lessons) {
      expect(lesson).not.toHaveProperty('activity');
    }
  });

  it('gives another revision of the details once someone changed one of them', async () => {
    const { courseId } = await draft();
    const { detailsRevision } = await contentOf(courseId);
    expect((await contentOf(courseId)).detailsRevision).toBe(detailsRevision);
    await author.call('patch', `/courses/${courseId}`, { title: 'New name' });
    expect((await contentOf(courseId)).detailsRevision).not.toBe(detailsRevision);
  });

  it('gives a course that was never divided as one module with one lesson', async () => {
    const courseId = await seedCourse(w.db, w.org, { title: 'One link' });
    const { modules } = await contentOf(courseId);
    expect(modules).toMatchObject([{ title: null, lessons: [{ id: courseId, kind: 'link' }] }]);
  });

  it('leaves the long texts out of the largest course there can be, and says so', async () => {
    const courseId = await seedCourse(w.db, w.org, {
      ...DIVIDED,
      title: 't'.repeat(MAX_TITLE_LENGTH),
      description: 'd'.repeat(MAX_DESCRIPTION_LENGTH),
    });
    const course = { organisationId: w.org, courseId };
    const modules = [await seedModule(w.db, course, 0), await seedModule(w.db, course, 1)];
    const lesson = {
      title: 't'.repeat(MAX_TITLE_LENGTH),
      description: 'd'.repeat(MAX_ITEM_DESCRIPTION_LENGTH),
    };
    for (let at = 0; at < MAX_COURSE_ITEMS; at += 1) {
      await seedItem(w.db, modules[at % 2], Math.floor(at / 2), lesson);
    }
    const { text } = await call('get_course_content', { courseId });
    expect(text.length).toBeLessThanOrEqual(MAX_PART_LENGTH);
    const content = CourseContentForAssistant.parse(JSON.parse(text));
    expect(content.leftOut).toMatch(/descriptions and addresses/);
    expect(content.modules.map(({ lessons }) => lessons.length)).toEqual([100, 100]);
    expect(content.modules[0].lessons[0]).not.toHaveProperty('description');
  });
});

describe('get_lesson_page', () => {
  it('gives a written page as Markdown, and the same over HTTP', async () => {
    const { pageId, pictureId } = await draft();
    const page = await pageOf(pageId);
    expect(page).toEqual({
      id: pageId,
      revision: 1,
      markdown: `Stay \\*calm\\*\n\n![](picture:${pictureId})`,
      nextBlock: null,
    });
    expect((await author.call('get', `/lesson-pages/${pageId}/markdown`)).body).toEqual(page);
  });

  it('answers a page with a block of a newer version, with a note in its place', async () => {
    const { pageId } = await draft();
    await setPage(pageId, [paragraph('Before'), { type: 'table', content: [] }]);
    expect((await pageOf(pageId)).markdown).toBe(
      'Before\n\n[a table: not shown here, kept as it is]',
    );
  });

  it('gives a long page in parts, each with the revision, so a change in between shows', async () => {
    const { pageId } = await draft();
    const long = Array.from({ length: 6 }, (_, at) => paragraph(`${at}`.repeat(30_000)));
    await setPage(pageId, long, 1);
    const first = await pageOf(pageId);
    expect(first).toMatchObject({ revision: 1, nextBlock: 3 });
    await setPage(pageId, long, 2);
    const second = await pageOf(pageId, 3);
    expect(second).toMatchObject({ revision: 2, nextBlock: null });
    expect(second.markdown.startsWith('3333')).toBe(true);
    const { tools } = await withClient(author, ({ client }) => client.listTools());
    const { description } = tools.find(({ name }) => name === 'get_lesson_page') ?? {};
    expect(description).toMatch(/revision differs.*start again/i);
  });
});

describe('what is not theirs, or not there', () => {
  it.each([
    ['get_course_content', { courseId: crypto.randomUUID() }],
    ['get_course_content', { courseId: 'x' }],
    ['get_course_content', {}],
    ['get_lesson_page', { pageId: crypto.randomUUID() }],
    ['get_lesson_page', { pageId: '../courses' }],
  ])('%s refuses %j', async (name, args) => {
    expect((await call(name, args)).failed).toBe(true);
  });

  it('refuses the course and the page of another company, by id', async () => {
    const { courseId, pageId } = await draft();
    const stranger = await w.actor(['admin', 'author'], w.otherOrg);
    for (const [name, args] of [
      ['get_course_content', { courseId }],
      ['get_lesson_page', { pageId }],
    ] as const) {
      const { failed, text } = await call(name, args, stranger);
      expect(failed).toBe(true);
      expect(JSON.parse(text)).toMatchObject({ error: { code: 'not_found' } });
    }
  });
});

it('logs ids and counts, and never a title or a word of a page', async () => {
  const { courseId, pageId } = await draft();
  const before = w.logLines().length;
  await contentOf(courseId);
  await pageOf(pageId);
  const lines = w.logLines().slice(before);
  expect(lines).toContainEqual(
    expect.objectContaining({
      msg: 'course content read',
      courseId,
      lessons: 4,
      userId: author.id,
    }),
  );
  expect(lines).toContainEqual(
    expect.objectContaining({ msg: 'lesson page read as markdown', pageId, revision: 1 }),
  );
  expect(JSON.stringify(lines)).not.toMatch(/Fire safety|calm|The plan|example\.test\/guide/);
});
