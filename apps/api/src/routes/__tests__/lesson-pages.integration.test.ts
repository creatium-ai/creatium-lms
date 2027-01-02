import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  bookDoc,
  CourseModules,
  LaunchResponse,
  LessonPage,
  LessonPicture,
  SavedPage,
} from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import { pageDoc } from '@open-lms/db/testing';
import { openWorld, type Actor, type World } from '../../__tests__/world.js';

const PNG = { contentType: 'image/png', data: 'iVBORw0KGgo=' };
let w: World;
let author: Actor;

beforeAll(async () => {
  w = await openWorld();
  author = await w.actor(['author']);
});
afterAll(() => w.close());

const addPicture = async () =>
  LessonPicture.parse((await author.call('post', '/lesson-pictures', PNG)).body).id;

/** A published course with one page in it, and someone who has it. */
async function readable(asBook = false) {
  const pictureId = await addPicture();
  const plain = pageDoc('Read me', [pictureId]);
  const doc = asBook
    ? bookDoc([
        {
          id: 'start',
          title: 'Start',
          level: 1,
          content: [],
          choices: [{ label: 'Read on', to: 'details' }],
        },
        {
          id: 'details',
          title: 'Details',
          level: 2,
          content: LessonPage.shape.doc.parse(plain).content,
        },
      ])
    : plain;
  const page = SavedPage.parse((await author.call('post', '/lesson-pages', { doc })).body);
  const added = await author.call('post', '/courses', { title: 'Fire safety' });
  const { id: courseId } = added.body as { id: string };
  const item = { title: 'First', content: { kind: 'page', pageId: page.id } };
  const saved = await author.call('put', `/courses/${courseId}/modules`, {
    revision: 0,
    modules: [{ title: 'One', items: [item] }],
  });
  const itemId = CourseModules.parse(saved.body).modules[0].items[0].id;
  expect((await author.call('post', `/courses/${courseId}/publish`)).status).toBeLessThan(300);
  const learner = await w.actor();
  await w.db
    .insert(schema.enrolments)
    .values({ organisationId: w.org, userId: learner.id, courseId });
  return { doc, page, pictureId, courseId, itemId, learner };
}

describe('a lesson that is a page', () => {
  it('refuses replacing a book with a plain page at the current revision', async () => {
    const doc = bookDoc([{ id: 'first', title: 'One', level: 1, content: [] }]);
    const { id, revision } = SavedPage.parse(
      (await author.call('post', '/lesson-pages', { doc })).body,
    );
    const path = '/lesson-pages/' + id;
    const result = await author.call('put', path, { revision, doc: pageDoc('Lost') });
    expect(result.body).toMatchObject({
      error: { code: 'validation_failed', message: expect.stringContaining('book') },
    });
    expect((await author.call('get', path)).body).toMatchObject({ revision, doc });
  });

  it.each(['gone', 'first'])('refuses a choice that leads to "%s"', async (to) => {
    const chapter = { id: 'first', title: 'One', level: 1 as const, content: [] };
    const good = bookDoc([chapter, { ...chapter, id: 'last', title: 'Two' }]);
    const added = await author.call('post', '/lesson-pages', { doc: good });
    const { id, revision } = SavedPage.parse(added.body);
    const doc = bookDoc([
      { ...chapter, choices: [{ label: 'Go on', to }] },
      { ...chapter, id: 'last', title: 'Two' },
    ]);
    expect((await author.call('post', '/lesson-pages', { doc })).status).toBe(400);
    const path = `/lesson-pages/${id}`;
    expect((await author.call('put', path, { revision, doc })).status).toBe(400);
    expect((await author.call('get', path)).body).toMatchObject({ revision, doc: good });
  });

  it.each([false, true])(
    'is read with its picture and then immutable (book %s)',
    async (asBook) => {
      const { doc, page, pictureId, courseId, itemId, learner } = await readable(asBook);
      const at = `/me/courses/${courseId}/items/${itemId}`;

      const launched = LaunchResponse.parse((await learner.call('post', `${at}/launch`)).body);
      expect(launched).toMatchObject({ content: { kind: 'page', pageId: page.id }, page: doc });
      expect((await learner.call('get', `${at}/pictures/${pictureId}`)).body).toMatchObject(PNG);
      expect((await learner.call('get', `${at}/pictures/${await addPicture()}`)).status).toBe(404);

      const change = { revision: page.revision, doc: pageDoc('New') };
      const refused = await author.call('put', `/lesson-pages/${page.id}`, change);
      expect(refused).toMatchObject({ status: 409, body: { error: { code: 'conflict' } } });
    },
  );

  it('is only read and written by who makes courses', async () => {
    const { page, pictureId, learner } = await readable();
    const answers = await Promise.all([
      learner.call('get', `/lesson-pages/${page.id}`),
      learner.call('post', '/lesson-pages', { doc: pageDoc('Mine') }),
      learner.call('get', `/lesson-pictures/${pictureId}`),
      learner.call('post', '/lesson-pictures', PNG),
    ]);
    expect(answers.map(({ status }) => status)).toEqual([403, 403, 403, 403]);
  });
});

const says = (text: string, more: object = {}) => ({
  type: 'paragraph',
  content: [{ type: 'text', text, ...more }],
});
const linkTo = (href: string) => says('x', { marks: [{ type: 'link', attrs: { href } }] });
const video = (url: string) => ({ type: 'video', attrs: { url } });
const embed = (more: object) => ({
  type: 'embed',
  attrs: { url: 'https://e.org/', title: 'Chart', ...more },
});

/** What would run in the browser of a learner, if a page could hold it. */
const HARMFUL: [string, unknown][] = [
  ['a script', { type: 'script', content: [{ type: 'text', text: 'alert(1)' }] }],
  ['HTML', { type: 'html', html: '<img src=x onerror=alert(1)>' }],
  ['an event attribute', { ...says('x'), attrs: { onclick: 'alert(1)' } }],
  ['a javascript: link', linkTo('javascript:alert(1)')],
  ['one with a line break in it', linkTo('java\nscript:alert(1)')],
  ['a data: link', linkTo('data:text/html,<script>alert(1)</script>')],
  ['a javascript: video', video('javascript:alert(1)')],
  ['a data: video', video('data:text/html,<script>alert(1)</script>')],
  ['a video by HTML', { type: 'video', attrs: { url: 'https://e.org/', srcdoc: '<script>' } }],
  ['a javascript: embed', embed({ url: 'javascript:alert(1)' })],
  ['an embed by HTML', embed({ srcdoc: '<script>alert(1)</script>' })],
  ['an embed code', embed({ url: '<iframe src="https://e.org/" onload="alert(1)"></iframe>' })],
  ['an embed that asks for the microphone', embed({ allow: 'microphone' })],
  ['a picture by its address', { type: 'image', attrs: { src: 'https://e.org/a.svg' } }],
];
const pageOf = (block: unknown) => ({ type: 'doc' as const, content: [block] });

describe('what could run in the browser of a learner', () => {
  it.each(HARMFUL)('takes no page with %s, new or changed', async (_name, block) => {
    const doc = pageOf(block);
    const { body } = await author.call('post', '/lesson-pages', { doc: pageDoc('One') });
    const { id, revision } = SavedPage.parse(body);
    const added = await author.call('post', '/lesson-pages', { doc });
    const changed = await author.call('put', `/lesson-pages/${id}`, { revision, doc });
    for (const answer of [added, changed]) {
      expect(answer).toMatchObject({ status: 400, body: { error: { code: 'validation_failed' } } });
    }
    const kept = LessonPage.parse((await author.call('get', `/lesson-pages/${id}`)).body);
    expect(kept.doc).toEqual(pageDoc('One'));
  });

  it('sends on no page with it, even one put into the database by hand', async () => {
    const { page, courseId, itemId, learner } = await readable();
    for (const [, block] of HARMFUL) {
      await w.db
        .update(schema.lessonPages)
        .set({ doc: pageOf(block) as never })
        .where(eq(schema.lessonPages.id, page.id));
      const answers = [
        await learner.call('post', `/me/courses/${courseId}/items/${itemId}/launch`),
        await author.call('get', `/lesson-pages/${page.id}`),
      ];
      for (const { status, body } of answers) {
        expect(status).toBe(500);
        expect(JSON.stringify(body)).not.toMatch(/alert|script|e\.org/);
      }
    }
  });
});

describe('writing a page', () => {
  const add = async () =>
    SavedPage.parse((await author.call('post', '/lesson-pages', { doc: pageDoc('One') })).body);

  it('does not write over what someone else saved', async () => {
    const { id, revision } = await add();
    const save = (text: string) =>
      author.call('put', `/lesson-pages/${id}`, { revision, doc: pageDoc(text) });
    expect((await save('Two')).status).toBe(200);
    expect(await save('Three')).toMatchObject({
      status: 409,
      body: { error: { code: 'page_changed' } },
    });
    const page = LessonPage.parse((await author.call('get', `/lesson-pages/${id}`)).body);
    expect(page).toEqual({ id, revision: revision + 1, doc: pageDoc('Two') });
  });

  it.each([
    ['HTML', '<p>words</p>'],
    ['a node it does not know', { type: 'doc', content: [{ type: 'script' }] }],
    ['a picture that is not there', pageDoc('x', ['0b8f6a0e-6a55-4d0e-9d55-0d0f5f8f6a09'])],
  ])('refuses %s', async (_name, doc) => {
    const answer = await author.call('post', '/lesson-pages', { doc });
    expect(answer).toMatchObject({ status: 400, body: { error: { code: 'validation_failed' } } });
  });

  it('refuses a file that is not the picture it says it is', async () => {
    const data = Buffer.from('<svg/>').toString('base64');
    expect((await author.call('post', '/lesson-pictures', { ...PNG, data })).status).toBe(400);
  });
});
