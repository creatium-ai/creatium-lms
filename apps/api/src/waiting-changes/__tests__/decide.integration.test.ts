import { deleteCourse, schema, setPublished } from '@open-lms/db';
import { seedOrganisation, unnamed } from '@open-lms/db/testing';
import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { type Assistant } from '../../mcp/__tests__/draft-world.js';
import { openWaitingWorld, type WaitingWorld } from './world.js';

const { auditEvents, mcpSettings, roleAssignments } = schema;

type Live = Awaited<ReturnType<WaitingWorld['live']>>;
type Person = Awaited<ReturnType<WaitingWorld['personOf']>>;

let w: WaitingWorld;
let author: Assistant;
let person: Person;
let course: Live;
let revision: number;
let detailsRevision: string;
beforeAll(async () => {
  w = await openWaitingWorld();
  author = await w.assistantOf();
  person = await w.personOf();
});
afterAll(() => w.close());
beforeEach(async () => {
  course = await w.live();
  ({ revision, detailsRevision } = await author.read(course.courseId));
});

const now = () => author.read(course.courseId);
const outline = async () =>
  (await now()).modules.map(({ title, lessons }) => [title, ...lessons.map((one) => one.title)]);

/** The id of what waits then. */
async function ask(name: string, args: object): Promise<string> {
  const { courseId } = course;
  const { body, text } = await author.call(name, { courseId, revision, ...args });
  expect(body.waiting, text).toBeDefined();
  return (body.waiting as { id: string }).id;
}
const askForModule = () => ask('add_module', { title: 'Exits', position: 1 });
const askForTitle = async () => {
  const { courseId } = course;
  const args = { courseId, detailsRevision, title: 'Fire drill' };
  const { body } = await author.call('update_course_details', args);
  return (body.waiting as { id: string }).id;
};
const askForPage = async () => {
  const { courseId, pageId, pictureId } = course;
  const markdown = `Stay *calm*\n\n![](picture:${pictureId})`;
  const args = { courseId, pageId, pageRevision: 1, from: 0, nextBlock: null, markdown };
  const { body, text } = await author.call('update_page_lesson', args);
  expect(body.waiting, text).toBeDefined();
  return (body.waiting as { id: string }).id;
};
const shown = async () => (await person.waiting(course.courseId)).map((one) => one.shown);
const decide = async (action: 'apply' | 'discard', id: string, who = person) => {
  const { status, body } = await who.decide(action, course.courseId, id);
  return { status, body };
};
const APPLIED = { status: 200, body: { state: 'applied' } };
const DISCARDED = { status: 200, body: { state: 'discarded' } };

describe('what a person sees, and gets with Apply', () => {
  it('new details, each beside the old one', async () => {
    const id = await askForTitle();
    expect(await person.waiting(course.courseId)).toEqual([
      {
        id,
        kind: 'details',
        name: 'Fire safety',
        askedBy: null,
        assistant: 'claude',
        askedAt: expect.any(String),
        shown: { before: { title: 'Fire safety' }, after: { title: 'Fire drill' } },
      },
    ]);
    expect(await decide('apply', id)).toEqual(APPLIED);
    expect(await now()).toMatchObject({ title: 'Fire drill', description: 'What to do' });
    expect(await person.waiting(course.courseId)).toEqual([]);
  });

  it('a new module in its place', async () => {
    const id = await askForModule();
    expect(await shown()).toEqual([{ before: null, after: { title: 'Exits', position: 1 } }]);
    expect(await decide('apply', id)).toEqual(APPLIED);
    expect(await outline()).toEqual([
      ['Exits'],
      ['Before', 'The plan', 'Read this page'],
      ['After'],
    ]);
  });

  it('a module with another name in another place', async () => {
    const id = await ask('rename_or_move_module', {
      moduleId: course.second,
      title: 'Later',
      position: 1,
    });
    expect(await shown()).toEqual([
      { before: { title: 'After', position: 2 }, after: { title: 'Later', position: 1 } },
    ]);
    expect(await decide('apply', id)).toEqual(APPLIED);
    expect((await outline()).map(([title]) => title)).toEqual(['Later', 'Before']);
  });

  it('a new lesson with a link', async () => {
    const link = { title: 'Film', description: 'Two minutes', url: 'https://example.test/film' };
    const id = await ask('add_link_lesson', { moduleId: course.first, position: 1, ...link });
    expect(await shown()).toEqual([
      { before: null, after: { ...link, module: 'Before', position: 1 } },
    ]);
    expect(await decide('apply', id)).toEqual(APPLIED);
    expect((await now()).modules[0].lessons[0]).toMatchObject({ kind: 'link', ...link });
  });

  it('a new lesson with a page', async () => {
    const page = { title: 'Why', markdown: 'Smoke **rises**.' };
    const id = await ask('add_page_lesson', { moduleId: course.second, ...page });
    const [seen] = await shown();
    expect(seen).toMatchObject({ before: null, after: { title: 'Why', module: 'After' } });
    expect(JSON.stringify(seen?.after.page)).toContain('rises');
    expect(await decide('apply', id)).toEqual(APPLIED);
    const [lesson] = (await now()).modules[1].lessons;
    const read = await author.call('get_lesson_page', { pageId: lesson.pageId });
    expect(read.body.markdown).toBe(page.markdown);
  });

  it('a lesson that moves, with only what differs', async () => {
    const id = await ask('rename_or_move_lesson', {
      lessonId: course.link,
      moduleId: course.second,
    });
    expect(await shown()).toEqual([{ before: { module: 'Before' }, after: { module: 'After' } }]);
    expect(await decide('apply', id)).toEqual(APPLIED);
    expect(await outline()).toEqual([
      ['Before', 'Read this page'],
      ['After', 'The plan'],
    ]);
  });

  it('a page written anew, in a page of its own: the old one is never written over', async () => {
    const id = await askForPage();
    const [change] = await person.waiting(course.courseId);
    expect(change).toMatchObject({ kind: 'page', name: 'Read this page' });
    expect(change.shown?.before?.page).not.toEqual(change.shown?.after.page);

    expect(await decide('apply', id)).toEqual(APPLIED);

    const [, lesson] = (await now()).modules[0].lessons;
    expect(lesson).toMatchObject({ id: course.page, title: 'Read this page' });
    expect(lesson.pageId).not.toBe(course.pageId);
    const read = await author.call('get_lesson_page', { pageId: lesson.pageId });
    expect(read.body.markdown).toMatch(/^Stay \*calm\*/);
  });
});

describe('a decision', () => {
  it('counts once: a second press hears the first, and nothing is done again', async () => {
    const id = await askForModule();
    expect(await decide('apply', id)).toEqual(APPLIED);
    expect(await decide('apply', id)).toEqual(APPLIED);
    expect(await decide('discard', id)).toEqual(APPLIED);
    expect(await outline()).toHaveLength(3);
  });

  it('to discard leaves the course as it was', async () => {
    const id = await askForModule();
    expect(await decide('discard', id)).toEqual(DISCARDED);
    expect(await decide('apply', id)).toEqual(DISCARDED);
    expect(await outline()).toHaveLength(2);
    expect((await now()).revision).toBe(revision);
  });

  it('is recorded for who made it, with who asked through what, beside the save', async () => {
    const id = await askForModule();
    await decide('apply', id);
    const about = and(
      eq(auditEvents.targetId, course.courseId),
      eq(auditEvents.actorId, person.id),
    );
    const records = await w.db.select().from(auditEvents).where(about);
    expect(records.map(({ action, via }) => [action, via]).sort()).toEqual([
      ['course.change_applied', null],
      ['course.modules_changed', null],
    ]);
    expect(records.find(({ action }) => action === 'course.change_applied')?.details).toEqual({
      changeId: id,
      assistant: 'claude',
      askedBy: author.id,
    });
    const line = { msg: 'course change applied', courseId: course.courseId, changeId: id };
    expect(w.webLog()).toContainEqual(expect.objectContaining({ ...line, userId: person.id }));
    expect(JSON.stringify(w.webLog())).not.toMatch(/Exits|Fire safety/);
  });

  it('on a page keeps a change of the outline that waits, and the other way round', async () => {
    const [module, page] = [await askForModule(), await askForPage()];
    expect(await decide('apply', page)).toEqual(APPLIED);
    expect(await shown()).toEqual([{ before: null, after: { title: 'Exits', position: 1 } }]);
    expect(await decide('apply', module)).toEqual(APPLIED);
    expect((await outline())[0]).toEqual(['Exits']);
  });
});

describe('a course that is something else by now', () => {
  it('refuses Apply, shows no old and new, and lets the change be discarded', async () => {
    const [module, title] = [await askForModule(), await askForTitle()];
    await w.change(course.courseId, { title: 'Smoke', modulesRevision: revision + 1 });

    expect(await shown()).toEqual([null, null]);
    for (const id of [module, title]) {
      const { status, body } = await decide('apply', id);
      expect([status, body.error.code]).toEqual([409, 'conflict']);
      expect(body.error.message).toMatch(/Discard it and ask again/);
    }
    expect(await outline()).toHaveLength(2);
    expect((await now()).title).toBe('Smoke');
    expect(await decide('discard', module)).toEqual(DISCARDED);
    expect(await decide('discard', title)).toEqual(DISCARDED);
  });

  it('takes the change when it was only unpublished', async () => {
    const id = await askForModule();
    await setPublished(w.db, unnamed(w.org), course.courseId, false);
    expect(await decide('apply', id)).toEqual(APPLIED);
    expect(await now()).toMatchObject({ published: false });
    expect(await outline()).toHaveLength(3);
  });

  it('has none of it once it is deleted', async () => {
    const id = await askForModule();
    await setPublished(w.db, unnamed(w.org), course.courseId, false);
    await deleteCourse(w.db, unnamed(w.org), course.courseId);
    expect((await person.list(course.courseId)).status).toBe(404);
    expect((await decide('apply', id)).status).toBe(404);
    expect((await decide('discard', id)).status).toBe(404);
  });
});

describe('who decides', () => {
  it('is anybody who manages courses, and nobody else', async () => {
    const id = await askForModule();
    for (const who of [await w.personOf('manager'), await w.personOf('learner')]) {
      expect((await who.list(course.courseId)).status).toBe(403);
      expect((await decide('apply', id, who)).status).toBe(403);
      expect((await decide('discard', id, who)).status).toBe(403);
    }
    const theirs = await w.personOf('author', await seedOrganisation(w.db));
    expect((await theirs.list(course.courseId)).status).toBe(404);
    expect((await decide('apply', id, theirs)).status).toBe(404);
    expect((await decide('discard', id, theirs)).status).toBe(404);
    expect(await outline()).toHaveLength(2);
    expect(await decide('apply', id)).toEqual(APPLIED);
  });

  it('is still a person when whoever asked may do nothing any more', async () => {
    const id = await askForModule();
    const asker = author;
    author = await w.assistantOf();
    await w.db.delete(roleAssignments).where(eq(roleAssignments.userId, asker.id));
    expect(await decide('apply', id)).toEqual(APPLIED);
    expect(await outline()).toHaveLength(3);
  });

  it.each([{ write: false }, { enabled: false }, { claude: false }])(
    'is still a person when the company switches assistants off: %o',
    async (off) => {
      const [module, page] = [await askForModule(), await askForPage()];
      const mine = eq(mcpSettings.organisationId, w.org);
      await w.db.update(mcpSettings).set(off).where(mine);
      try {
        expect(await person.waiting(course.courseId)).toHaveLength(2);
        expect(await decide('apply', module)).toEqual(APPLIED);
        expect(await decide('discard', page)).toEqual(DISCARDED);
      } finally {
        await w.db
          .update(mcpSettings)
          .set({ write: true, enabled: true, claude: true })
          .where(mine);
      }
      expect(await outline()).toHaveLength(3);
    },
  );
});
