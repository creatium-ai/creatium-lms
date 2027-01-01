import { Course, CourseModules, MyOutline } from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { type Actor } from '../../__tests__/world.js';
import {
  type CourseWorld,
  filesIn,
  jsonIn,
  openCourseWorld,
} from '../../course-file/__tests__/course-world.js';

let w: CourseWorld;
let author: Actor;
let learner: Actor;
let courseId: string;
let read: CourseModules;

const ABOVE = 'Watch this first.\nIt takes 5 minutes.';
const BELOW = 'Now talk to your manager.';
const content = { kind: 'link', url: 'https://example.test/guide', completionRule: 'on_open' };

beforeAll(async () => {
  w = await openCourseWorld();
  author = await w.actor(['author']);
  learner = await w.actor(['learner']);
});
afterAll(() => w.close());

const save = (modules: object[], revision: number, as = author) =>
  as.call('put', `/courses/${courseId}/modules`, { revision, wasPublished: false, modules });

beforeEach(async () => {
  const made = await author.call('post', '/courses', { title: 'Road safety' });
  courseId = Course.parse(made.body).id;
  const items = [
    { title: 'Guide', content },
    { title: 'Practice', content, textAbove: ABOVE },
  ];
  const saved = await save([{ title: 'Welcome', items, textBelow: BELOW }], 0);
  read = CourseModules.parse(saved.body);
});

/** What is stored, as an author sends it who changes only the texts. */
const withTexts = (textAbove?: unknown, textBelow?: unknown) =>
  read.modules.map(({ id, title, items }) => ({
    ...{ id, title, textBelow },
    items: items.map((item, at) => ({
      ...{ id: item.id, title: item.title },
      ...(at === 1 && { textAbove }),
    })),
  }));

it('gives an author and a learner the texts, beside two lessons and not as more of them', async () => {
  const [module] = read.modules;
  expect(module).toMatchObject({ textBelow: BELOW, items: [{}, { textAbove: ABOVE }] });
  expect(module.items[0]).not.toHaveProperty('textAbove');
  await author.call('post', `/courses/${courseId}/publish`, {});
  await w.db
    .insert(schema.enrolments)
    .values({ organisationId: author.organisationId, userId: learner.id, courseId });
  for (const answer of [
    await learner.call('get', `/me/courses/${courseId}/outline`),
    await author.call('get', `/courses/${courseId}/preview/outline`),
  ]) {
    const outline = MyOutline.parse(answer.body);
    expect(outline.itemCounts).toEqual({ total: 2, completed: 0 });
    expect(outline.modules).toMatchObject([
      { textBelow: BELOW, items: [{}, { textAbove: ABOVE }] },
    ]);
  }
});

it('keeps what a save leaves out, and removes what it sends as null', async () => {
  const same = CourseModules.parse((await save(withTexts(), read.revision)).body);
  expect(same).toEqual(read);
  const { body } = await save(withTexts(null, null), read.revision);
  expect(JSON.stringify(body)).not.toMatch(/textAbove|textBelow/);
});

it.each([[''], ['  '], ['x'.repeat(1001)], ['a\u0000b'], [5]])(
  'refuses a text that cannot be one',
  async (text) => {
    expect((await save(withTexts(text), read.revision)).status).toBe(400);
    expect((await save(withTexts(undefined, text), read.revision)).status).toBe(400);
  },
);

it('lets only an author write them, on the version that they saw', async () => {
  expect((await save(withTexts('Hello'), read.revision, learner)).status).toBe(403);
  const stale = await save(withTexts('Hello'), read.revision + 5);
  expect(stale.body.error.code).toBe('modules_changed');
});

it('keeps them in the file of a course, which says that it needs version 10', async () => {
  const zip = await w.download(author, courseId);
  const file = jsonIn(await filesIn(zip));
  expect(file).toMatchObject({
    version: 10,
    modules: [{ textBelow: BELOW, lessons: [{}, { textAbove: ABOVE }] }],
  });
  const checked = await author.upload('/courses/import/check', zip, 'application/zip', 'post');
  expect(checked.body.modules).toMatchObject([
    { textBelow: BELOW, lessons: [{}, { textAbove: ABOVE }] },
  ]);
  const { course } = await w.bringIn(author, zip);
  expect(jsonIn(await filesIn(await w.download(author, course.id)))).toEqual(file);
  await save(withTexts(null, null), read.revision);
  expect(jsonIn(await filesIn(await w.download(author, courseId))).version).toBe(1);
});
