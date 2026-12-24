import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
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
async function readable() {
  const pictureId = await addPicture();
  const doc = pageDoc('Read me', [pictureId]);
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
  it('is written, read by a learner with its picture, and then left as it is', async () => {
    const { doc, page, pictureId, courseId, itemId, learner } = await readable();
    const at = `/me/courses/${courseId}/items/${itemId}`;

    const launched = LaunchResponse.parse((await learner.call('post', `${at}/launch`)).body);
    expect(launched).toMatchObject({ content: { kind: 'page', pageId: page.id }, page: doc });
    expect((await learner.call('get', `${at}/pictures/${pictureId}`)).body).toMatchObject(PNG);
    expect((await learner.call('get', `${at}/pictures/${await addPicture()}`)).status).toBe(404);

    const change = { revision: page.revision, doc: pageDoc('New') };
    const refused = await author.call('put', `/lesson-pages/${page.id}`, change);
    expect(refused).toMatchObject({ status: 409, body: { error: { code: 'conflict' } } });
  });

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
