import {
  Course,
  CourseContentForAssistant,
  CourseModules,
  MyCourse,
  MyOutline,
} from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { type Actor } from '../../__tests__/world.js';
import {
  type CourseWorld,
  filesIn,
  jsonIn,
  openCourseWorld,
} from '../../course-file/__tests__/course-world.js';
import { buildZip } from '../../scorm/package/__tests__/zip-builder.js';

let w: CourseWorld;
let author: Actor;
let learner: Actor;
let courseId: string;
let read: CourseModules;

const SECRET = 'Zebra crossing';
const content = { kind: 'link', url: 'https://example.test/guide', completionRule: 'on_open' };
const FIRST = {
  title: 'Welcome',
  items: [
    { title: 'Guide', content },
    { title: SECRET, content },
  ],
};
const SECOND = { title: 'Later', items: [{ title: 'Practice', content }] };

beforeAll(async () => {
  w = await openCourseWorld();
  author = await w.actor(['author']);
  learner = await w.actor(['learner']);
});
afterAll(() => w.close());

const save = async (modules: object[], revision = read.revision, as = author) =>
  as.call('put', `/courses/${courseId}/modules`, { revision, wasPublished: true, modules });
const publish = () => author.call('post', `/courses/${courseId}/publish`, {});

/** What is stored, as an author sends it who changes only what is hidden. */
const marked = (lesson: boolean, module = false) =>
  read.modules.map(({ id, title, items }, at) => ({
    ...{ id, title, ...(at === 0 && { hidden: module }) },
    items: items.map((item) => ({
      ...{ id: item.id, title: item.title },
      ...(item.title === SECRET && { hidden: lesson }),
    })),
  }));

beforeEach(async () => {
  const made = await author.call('post', '/courses', { title: 'Road safety' });
  courseId = Course.parse(made.body).id;
  read = CourseModules.parse(
    (
      await author.call('put', `/courses/${courseId}/modules`, {
        revision: 0,
        modules: [FIRST, SECOND],
      })
    ).body,
  );
  expect((await publish()).status).toBe(200);
  await w.db
    .insert(schema.enrolments)
    .values({ organisationId: author.organisationId, userId: learner.id, courseId });
});

const mine = `/me/courses/`;
const launch = (itemId: string) =>
  learner.call('post', `${mine}${courseId}/items/${itemId}/launch`, {});
const search = () => learner.call('get', '/me/lesson-search?q=zebra');
const lessonAt = (module: number, item: number) => read.modules[module].items[item].id;

it.each([
  ['a lesson', [true, false], { total: 2, completed: 0 }],
  ['a module', [false, true], { total: 1, completed: 0 }],
] as const)('answers a learner as if %s that is hidden did not exist', async (_, marks, counts) => {
  expect(JSON.stringify((await search()).body)).toContain(SECRET);
  const saved = await save(marked(...marks));
  expect(saved.status).toBe(200);
  // The author still has it, with its mark.
  expect(JSON.stringify(saved.body)).toContain(SECRET);
  expect(JSON.stringify(saved.body)).toContain('"hidden":true');

  const outline = await learner.call('get', `${mine}${courseId}/outline`);
  expect(MyOutline.parse(outline.body).itemCounts).toEqual(counts);
  const course = await learner.call('get', `${mine}${courseId}`);
  expect(MyCourse.parse(course.body).itemCounts).toEqual(counts);
  const found = await search();
  const preview = await author.call('get', `/courses/${courseId}/preview/outline`);
  for (const { status, body } of [outline, course, found, preview]) {
    expect(status).toBe(200);
    expect(JSON.stringify(body)).not.toMatch(/zebra|"hidden"/i);
  }

  const unknown = await launch(crypto.randomUUID());
  const refused = await launch(lessonAt(0, 1));
  expect(refused.status).toBe(404);
  expect(refused.body.error).toMatchObject({
    code: unknown.body.error.code,
    message: unknown.body.error.message,
  });
  expect((await launch(lessonAt(1, 0))).status).toBe(200);
});

it('tells an author why the last lesson that learners see cannot be hidden', async () => {
  const all = marked(false, true).map((module) => ({ ...module, hidden: true }));
  const refused = await save(all);
  expect(refused.status).toBe(409);
  const problem = {
    message: expect.stringContaining('Show at least one'),
    details: [{ path: 'hidden' }],
  };
  expect(refused.body.error).toMatchObject(problem);

  await author.call('post', `/courses/${courseId}/unpublish`);
  expect((await save(all)).status).toBe(200);
  const unpublished = await publish();
  expect(unpublished.status).toBe(409);
  expect(unpublished.body.error).toMatchObject(problem);
});

it('lets only those hide who may change the lessons', async () => {
  expect((await save(marked(true), read.revision, learner)).status).toBe(403);
  expect((await save(marked(true), read.revision + 5)).body.error.code).toBe('modules_changed');
});

it('tells an assistant what is hidden', async () => {
  await save(marked(true, true));
  const answer = await author.call('get', `/courses/${courseId}/content`);
  const [first, second] = CourseContentForAssistant.parse(answer.body).modules;
  expect([first.hidden, ...first.lessons.map(({ hidden }) => hidden)]).toEqual([
    true,
    undefined,
    true,
  ]);
  expect(second).not.toHaveProperty('hidden');
});

it('keeps it hidden in the file of a course and in the course made from it', async () => {
  await save(marked(true));
  const zip = await w.download(author, courseId);
  const file = jsonIn(await filesIn(zip));
  expect(file).toMatchObject({ version: 7, modules: [{ lessons: [{}, { hidden: true }] }, {}] });
  file.modules[1].hidden = true;
  const again = buildZip([{ name: 'course.json', data: JSON.stringify(file) }]);
  const { course } = await w.bringIn(author, again);
  expect(jsonIn(await filesIn(await w.download(author, course.id)))).toEqual(file);

  // The one lesson that learners would see has to be one they must take.
  file.modules[0].lessons[0].optional = true;
  const invalid = buildZip([{ name: 'course.json', data: JSON.stringify(file) }]);
  expect((await w.send(author, invalid)).status).toBe(422);
});
