import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { LINK_ACTIVITIES, MAX_COURSE_MODULES } from '@open-lms/contracts';
import { deleteCourse, restoreCourse, schema } from '@open-lms/db';
import { seedModule, seedOrganisation } from '@open-lms/db/testing';
import { and, eq } from 'drizzle-orm';
import { openDraftWorld, WEB, type Assistant, type DraftWorld } from './draft-world.js';

const TOOLS = [
  'update_course_details',
  'add_module',
  'rename_or_move_module',
  'add_page_lesson',
  'update_page_lesson',
  'add_link_lesson',
  'rename_or_move_lesson',
];
/** The modules of a new draft, with their lessons. */
const UNTOUCHED = [['Before', 'The plan', 'Read this page'], ['After']];
const URL_A = 'https://example.test/exits';

let w: DraftWorld;
let author: Assistant;
beforeAll(async () => {
  w = await openDraftWorld();
  author = await w.assistantOf();
});
afterAll(() => w.close());

type Draft = Awaited<ReturnType<DraftWorld['draft']>>;
const { courses, courseItems, auditEvents, mcpSettings } = schema;

const done = async (name: string, args: object) => {
  const { failed, text, body } = await author.call(name, args);
  expect(failed, text).toBe(false);
  return body as Record<string, never>;
};
const outline = async (courseId: string) =>
  (await author.read(courseId)).modules.map(({ title, lessons }) => [
    title,
    ...lessons.map((lesson) => lesson.title),
  ]);
const publish = (courseId: string) =>
  w.db.update(courses).set({ published: true }).where(eq(courses.id, courseId));

/** One call of each tool that would work, from what was just read. */
async function callsOn({ courseId, second, link, pageId }: Draft): Promise<[string, object][]> {
  const { revision, detailsRevision } = await author.read(courseId);
  const lesson = { courseId, revision, moduleId: second, title: 'New' };
  const part = { pageRevision: 1, from: 0, nextBlock: null };
  return [
    ['update_course_details', { courseId, detailsRevision, title: 'New' }],
    ['add_module', { courseId, revision, title: 'New' }],
    ['rename_or_move_module', { courseId, revision, moduleId: second, title: 'New' }],
    ['add_page_lesson', { ...lesson, markdown: 'New' }],
    ['update_page_lesson', { courseId, pageId, ...part, markdown: 'New' }],
    ['add_link_lesson', { ...lesson, url: URL_A }],
    ['rename_or_move_lesson', { courseId, revision, lessonId: link, title: 'New' }],
  ];
}

describe('who can change a draft from a chat', () => {
  it('lists the tools for who makes courses, and says which write over something', async () => {
    const tools = (await author.tools()).filter(({ name }) => TOOLS.includes(name));
    expect(tools.map(({ name }) => name).sort()).toEqual([...TOOLS].sort());
    const over = tools.filter(({ annotations }) => 'destructiveHint' in annotations);
    const names = over
      .filter(({ annotations }) => (annotations as { destructiveHint: boolean }).destructiveHint)
      .map(({ name }) => name);
    expect(names.sort()).toEqual([
      'rename_or_move_lesson',
      'rename_or_move_module',
      'update_course_details',
      'update_page_lesson',
    ]);
    const link = tools.find(({ name }) => name === 'add_link_lesson');
    expect(link?.description).toMatch(/coach.*roleplay.*assessment.*nothing is authored here/i);
    for (const { annotations, description } of tools) {
      expect(annotations).toMatchObject({ readOnlyHint: false });
      expect(description).toMatch(/not published/);
    }
  });

  it('has none of them for somebody who may not manage courses, and refuses each', async () => {
    const other = await w.assistantOf(w.org, { role: 'manager' });
    const names = (await other.tools()).map(({ name }) => name);
    expect(names.filter((name) => TOOLS.includes(name))).toEqual([]);
    const draft = await w.draft();
    for (const [name, args] of await callsOn(draft)) {
      expect((await other.call(name, args)).text).toContain(`Tool ${name} not found`);
    }
    expect(await outline(draft.courseId)).toEqual(UNTOUCHED);
  });

  it('changes nothing for who agreed to reading only, whichever of them is called', async () => {
    const reader = await w.assistantOf(w.org, { scope: 'mcp:read' });
    const draft = await w.draft();
    for (const [name, args] of await callsOn(draft)) {
      expect((await reader.send(name, args)).status, name).toBe(403);
    }
    expect(await outline(draft.courseId)).toEqual(UNTOUCHED);
  });

  it('has none of them where the installation does not allow changes', async () => {
    const closed = await openDraftWorld({ writes: false });
    const other = await closed.assistantOf();
    const { courseId } = await closed.draft();
    const names = (await other.tools()).map(({ name }) => name);
    expect(names).toContain('get_course_content');
    expect(names.filter((name) => TOOLS.includes(name))).toEqual([]);
    const { revision } = await other.read(courseId);
    const add = await other.call('add_module', { courseId, revision, title: 'New' });
    expect(add.failed).toBe(true);
    expect((await other.read(courseId)).modules).toHaveLength(2);
    await closed.close();
  });

  it.each([
    ['did not turn changes on', { write: false }, { write: true }],
    ['turned off the tools for courses', { groupsOff: ['courses' as const] }, { groupsOff: [] }],
  ])('has none of them for a company that %s, until it does', async (_what, off, on) => {
    const org = await seedOrganisation(w.db);
    const other = await w.assistantOf(org);
    const set = (values: typeof off | typeof on) =>
      w.db.update(mcpSettings).set(values).where(eq(mcpSettings.organisationId, org));
    const { courseId } = await w.draft(org);
    const { revision } = await other.read(courseId);
    const add = { courseId, revision, title: 'New' };
    await set(off);
    const names = (await other.tools()).map(({ name }) => name);
    expect(names).toContain('list_my_courses');
    expect(names.filter((name) => TOOLS.includes(name))).toEqual([]);
    expect((await other.call('add_module', add)).failed).toBe(true);
    await set(on);
    expect(await other.call('add_module', add)).toMatchObject({ failed: false });
  });
});

describe('what each tool changes', () => {
  it('update_course_details writes what was sent and leaves the rest', async () => {
    const { courseId } = await w.draft();
    const { detailsRevision } = await author.read(courseId);
    const change = { title: 'Fire', objectives: ['Find the exits'], category: 'Safety' };
    const answer = await done('update_course_details', { courseId, detailsRevision, ...change });
    const now = await author.read(courseId);
    expect(now).toMatchObject({ ...change, description: 'What to do', published: false });
    expect(answer).toEqual({
      courseId,
      link: `${WEB}/admin/courses/${courseId}`,
      detailsRevision: now.detailsRevision,
    });
  });

  it('add_module adds one, at its place or at the end', async () => {
    const { courseId } = await w.draft();
    const { revision } = await author.read(courseId);
    const first = await done('add_module', { courseId, revision, title: 'First', position: 1 });
    const { modules, revision: now } = await author.read(courseId);
    expect(first).toMatchObject({ revision: now, moduleId: modules[0].id });
    await done('add_module', { courseId, revision: now, title: 'Last' });
    expect((await outline(courseId)).map(([title]) => title)).toEqual([
      'First',
      'Before',
      'After',
      'Last',
    ]);
  });

  it('rename_or_move_module changes the name and the place, and keeps the lessons in it', async () => {
    const { courseId, first, second } = await w.draft();
    const before = await author.read(courseId);
    const change = { courseId, moduleId: first, title: 'Start', position: 2 };
    const answer = await done('rename_or_move_module', { ...change, revision: before.revision });
    const now = await author.read(courseId);
    expect(answer).toEqual({
      courseId,
      link: `${WEB}/admin/courses/${courseId}`,
      moduleId: first,
      revision: now.revision,
    });
    expect(now.modules.map(({ id, title }) => [id, title])).toEqual([
      [second, 'After'],
      [first, 'Start'],
    ]);
    expect(now.modules[1].lessons).toEqual(before.modules[0].lessons);
  });

  it('builds a course from nothing, each step from the revision of the one before', async () => {
    const { id: courseId } = await done('create_draft_course', { title: 'Ladders' });
    const { revision } = await author.read(courseId);
    const module = await done('add_module', { courseId, revision, title: 'Basics' });
    const at = { courseId, moduleId: module.moduleId };
    const page = { ...at, title: 'Why', markdown: '## Why\n\nLadders **slip**.' };
    const added = await done('add_page_lesson', { ...page, revision: module.revision });
    const link = { ...at, title: 'Film', url: URL_A, description: 'Two minutes', position: 1 };
    await done('add_link_lesson', { ...link, revision: added.revision });
    expect(await outline(courseId)).toEqual([['Basics', 'Film', 'Why']]);
    const [{ lessons }] = (await author.read(courseId)).modules;
    expect(lessons).toMatchObject([
      { kind: 'link', url: URL_A, description: 'Two minutes' },
      { kind: 'page', id: added.lessonId, pageId: added.pageId, pageRevision: 1 },
    ]);
    const read = await done('get_lesson_page', { pageId: added.pageId });
    expect(read).toMatchObject({ markdown: page.markdown, revision: added.pageRevision });
  });

  it.each([...LINK_ACTIVITIES.map((one) => [one, one] as const), ['none', undefined] as const])(
    'add_link_lesson keeps the activity of a link, also after a new name: %s',
    async (_name, activity) => {
      const { courseId, second: moduleId } = await w.draft();
      const { revision } = await author.read(courseId);
      const lesson = { courseId, moduleId, revision, title: 'Practice', url: URL_A };
      const added = await done('add_link_lesson', { ...lesson, ...(activity && { activity }) });
      const { lessonId } = added;
      const change = { courseId, lessonId, revision: added.revision, title: 'Try it' };
      await done('rename_or_move_lesson', change);
      const [item] = await w.db.select().from(courseItems).where(eq(courseItems.id, lessonId));
      expect(item).toMatchObject({
        title: 'Try it',
        kind: 'link',
        contentUrl: URL_A,
        activity: activity ?? null,
        openIn: 'tab',
        mayRecord: false,
      });
      const [, { lessons }] = (await author.read(courseId)).modules;
      expect(lessons[0].activity).toBe(activity);
    },
  );

  it('update_page_lesson writes a page as it was read, picture and all, with one word new', async () => {
    const { courseId, pageId, pictureId } = await w.draft();
    const page = await done('get_lesson_page', { pageId });
    const markdown = String(page.markdown).replace('calm', '*calm*');
    const part = { pageRevision: page.revision, nextBlock: page.nextBlock, markdown };
    const answer = await done('update_page_lesson', { courseId, pageId, ...part });
    expect(answer).toMatchObject({ courseId, pageId, pageRevision: 2 });
    expect(await done('get_lesson_page', { pageId })).toMatchObject({
      revision: 2,
      markdown: `Stay *calm*\n\n![](picture:${pictureId})`,
    });
  });

  it('rename_or_move_lesson changes the name and the place, and keeps the rest of it', async () => {
    const { courseId, second, link } = await w.draft();
    const { revision } = await author.read(courseId);
    const change = { courseId, revision, lessonId: link, title: 'Plan', moduleId: second };
    const answer = await done('rename_or_move_lesson', change);
    expect(answer).toMatchObject({ lessonId: link, moduleId: second });
    expect(await outline(courseId)).toEqual([
      ['Before', 'Read this page'],
      ['After', 'Plan'],
    ]);
    const [, { lessons }] = (await author.read(courseId)).modules;
    expect(lessons[0]).toMatchObject({ description: 'Two minutes', kind: 'link' });
  });
});

describe('what no tool does', () => {
  it('changes a published course: it says why, and nothing is saved', async () => {
    const draft = await w.draft();
    const calls = await callsOn(draft);
    // After the read, so the revisions are still the right ones.
    await publish(draft.courseId);
    const before = await author.read(draft.courseId);
    for (const [name, args] of calls) {
      const { failed, body } = await author.call(name, args);
      expect(failed, name).toBe(true);
      expect(body.error, name).toMatchObject({ code: 'conflict' });
      expect(body.error?.message, name).toMatch(/published.*in the LMS/);
    }
    expect(await author.read(draft.courseId)).toEqual(before);
  });

  it('changes a course that was deleted after the read, and the course can come back as it was', async () => {
    const draft = await w.draft();
    const calls = await callsOn(draft);
    const before = await author.read(draft.courseId);
    const actor = { id: null, organisationId: w.org, requestId: null };
    await deleteCourse(w.db, actor, draft.courseId);
    for (const [name, args] of calls) {
      const { failed, body } = await author.call(name, args);
      expect(failed, name).toBe(true);
      expect(body.error, name).toMatchObject({ code: 'not_found' });
    }
    await restoreCourse(w.db, actor, draft.courseId);
    expect(await author.read(draft.courseId)).toEqual(before);
  });

  it('writes over what someone changed after the read: it says to read it again', async () => {
    const draft = await w.draft();
    const calls = await callsOn(draft);
    for (const [name, args] of await callsOn(draft)) {
      if (['update_course_details', 'add_module', 'update_page_lesson'].includes(name)) {
        await done(name, args);
      }
    }
    const before = await author.read(draft.courseId);
    for (const [name, args] of calls) {
      const { failed, body } = await author.call(name, args);
      expect(failed, name).toBe(true);
      expect(body.error?.message, name).toMatch(/nothing was saved.*Read it again/);
    }
    expect(await author.read(draft.courseId)).toEqual(before);
  });

  it('reaches the course of another company', async () => {
    const theirs = await w.draft(await seedOrganisation(w.db));
    const mine = await w.draft();
    const revision = 0;
    const lesson = { revision, moduleId: theirs.second, title: 'New' };
    const part = { pageRevision: 1, nextBlock: null, markdown: 'New' };
    const { courseId } = theirs;
    for (const [name, args] of [
      ['update_course_details', { courseId, detailsRevision: 'a1', title: 'New' }],
      ['add_module', { courseId, revision, title: 'New' }],
      ['rename_or_move_module', { courseId, revision, moduleId: theirs.second, title: 'New' }],
      ['add_page_lesson', { courseId, ...lesson, markdown: 'New' }],
      ['add_link_lesson', { courseId, ...lesson, url: URL_A }],
      ['rename_or_move_lesson', { courseId, revision, lessonId: theirs.link, title: 'New' }],
      ['update_page_lesson', { courseId, pageId: theirs.pageId, ...part }],
      // Their module, lesson, page or picture named beside a course of the caller's own.
      ['add_link_lesson', { ...lesson, courseId: mine.courseId, url: URL_A }],
      [
        'rename_or_move_module',
        { courseId: mine.courseId, revision, moduleId: theirs.second, position: 1 },
      ],
      [
        'rename_or_move_lesson',
        { courseId: mine.courseId, revision, lessonId: theirs.link, position: 1 },
      ],
      ['update_page_lesson', { courseId: mine.courseId, pageId: theirs.pageId, ...part }],
    ] as const) {
      const { failed, body } = await author.call(name, args);
      expect(failed, name).toBe(true);
      expect(body.error, name).toMatchObject({ code: 'not_found' });
    }
    const picture = `![](picture:${theirs.pictureId})`;
    const page = { ...lesson, moduleId: mine.second, courseId: mine.courseId, markdown: picture };
    expect((await author.call('add_page_lesson', page)).body.error?.details).toEqual([
      { path: 'markdown', message: 'A picture in it is not there' },
    ]);
    expect(await outline(mine.courseId)).toEqual(UNTOUCHED);
  });

  it('changes a page of another course than the one it names', async () => {
    const [one, two] = [await w.draft(), await w.draft()];
    const part = { pageRevision: 1, nextBlock: null, markdown: 'New' };
    const args = { courseId: one.courseId, pageId: two.pageId, ...part };
    expect((await author.call('update_page_lesson', args)).body.error?.code).toBe('not_found');
  });

  it('keeps Markdown that does not fit: it names each line and saves nothing', async () => {
    const { courseId, second } = await w.draft();
    const { revision } = await author.read(courseId);
    const lesson = { courseId, revision, moduleId: second, title: 'Table' };
    const markdown = 'Words\n\n| a | b |\n|---|---|\n| 1 | 2 |';
    const { body } = await author.call('add_page_lesson', { ...lesson, markdown });
    expect(body.error).toMatchObject({ code: 'validation_failed' });
    expect(JSON.stringify(body.error?.details)).toMatch(/Line 3: .*table/);
    expect((await author.read(courseId)).revision).toBe(revision);
  });

  it('fills a course over what it holds', async () => {
    const { courseId } = await w.draft();
    for (let at = 2; at < MAX_COURSE_MODULES; at += 1) {
      await seedModule(w.db, { organisationId: w.org, courseId }, at);
    }
    const { revision } = await author.read(courseId);
    const { body } = await author.call('add_module', { courseId, revision, title: 'One more' });
    expect(body.error?.message).toBe(`A course holds at most ${MAX_COURSE_MODULES} modules`);
  });
});

it('records each change of the course with the person and the assistant', async () => {
  const draft = await w.draft();
  const [details, module] = await callsOn(draft);
  await done(...details);
  await done(...module);
  const records = await w.db
    .select()
    .from(auditEvents)
    .where(and(eq(auditEvents.targetId, draft.courseId), eq(auditEvents.via, 'claude')));
  expect(records.map(({ action, actorId }) => [action, actorId]).sort()).toEqual([
    ['course.modules_changed', author.id],
    ['course.updated', author.id],
  ]);
});

it('logs who changed what through which assistant, and never a word of it', async () => {
  const draft = await w.draft();
  const before = w.logLines().length;
  const { revision } = await author.read(draft.courseId);
  const { courseId, second: moduleId, pageId } = draft;
  const lesson = { courseId, revision, moduleId, title: 'Secret title', markdown: 'Secret words' };
  const { lessonId } = await done('add_page_lesson', lesson);
  const part = { pageRevision: 1, nextBlock: null, markdown: 'Secret page' };
  await done('update_page_lesson', { courseId, pageId, ...part });
  const lines = w.logLines().slice(before);
  const said = { msg: 'draft course changed', userId: author.id, assistant: 'claude', courseId };
  expect(lines).toContainEqual(
    expect.objectContaining({ ...said, change: 'new_page_lesson', moduleId, lessonId }),
  );
  expect(lines).toContainEqual(
    expect.objectContaining({ ...said, change: 'page', pageId, pageRevision: 2 }),
  );
  expect(lines).toContainEqual(
    expect.objectContaining({ msg: 'mcp tool call', tool: 'add_page_lesson', assistant: 'claude' }),
  );
  expect(JSON.stringify(lines)).not.toMatch(/Secret|Stay calm|Fire safety/);
});
