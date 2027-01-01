import { CheckedCourseFile } from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import { seedCourse, seedItem, seedLtiTool, seedModule, toolItem } from '@open-lms/db/testing';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { type Actor } from '../../__tests__/world.js';
import { buildZip } from '../../scorm/package/__tests__/zip-builder.js';
import { type CourseWorld, EMPTY, filesIn, jsonIn, openCourseWorld } from './course-world.js';

const { auditEvents, courses, packageLeftovers } = schema;

let w: CourseWorld;
let author: Actor;
beforeAll(async () => {
  w = await openCourseWorld();
  author = await w.actor(['author']);
});
afterAll(() => w.close());

const check = (zip: Buffer) =>
  author.upload('/courses/import/check', zip, 'application/zip', 'post');
const kept = async () => ({
  rows: await Promise.all([auditEvents, courses, packageLeftovers].map((of) => w.db.$count(of))),
  objects: w.media.keys().length,
});

it('says what an import then makes, and makes nothing itself', async () => {
  const zip = await w.download(author, await w.wholeCourse(author));
  const before = await kept();
  const res = await check(zip);
  expect(res.status).toBe(200);
  expect(await kept()).toEqual(before);
  const checked = CheckedCourseFile.parse(res.body);
  expect(checked).toMatchObject({ title: 'Brände löschen', kind: null, toolsLeftOut: [] });
  expect(checked.modules?.map(({ title }) => title)).toEqual([
    'First steps',
    'Practice',
    'Nothing yet',
  ]);
  const lessons = checked.modules?.flatMap((module) => module.lessons) ?? [];
  expect(new Set(lessons.map(({ kind }) => kind))).toEqual(
    new Set(['link', 'page', 'video', 'scorm', 'cmi5']),
  );
  const { course } = await w.bringIn(author, zip);
  expect(course.moduleCounts).toEqual({ modules: 3, items: lessons.length });
});

it('names an uploaded video as a video, and a course that is one thing by its type', async () => {
  const films = CheckedCourseFile.parse(
    (await check(await w.download(author, await w.filmLessons()))).body,
  );
  expect(films.modules?.[0].lessons.map(({ kind }) => kind)).toEqual(['video', 'link', 'video']);
  const talk = CheckedCourseFile.parse(
    (await check(await w.download(author, await w.videoCourse()))).body,
  );
  expect(talk).toMatchObject({ kind: 'video', modules: null });
});

it('takes the lessons of an outside tool out of the modules, and names them', async () => {
  const { id: toolId } = await seedLtiTool(w.db, w.org);
  const courseId = await seedCourse(w.db, w.org, EMPTY);
  const at = await seedModule(w.db, { organisationId: w.org, courseId }, 0, 'Practice');
  await seedItem(w.db, at, 0, toolItem(toolId));
  await seedItem(w.db, at, 1, { title: 'A site', optional: true });
  const { body } = await check(await w.download(author, courseId));
  expect(body).toEqual({
    title: expect.any(String),
    kind: null,
    modules: [{ title: 'Practice', lessons: [{ title: 'A site', kind: 'link', optional: true }] }],
    toolsLeftOut: [{ module: 'Practice', title: 'Practice in the tool' }],
  });
});

it('refuses a damaged file as an import does, and says where', async () => {
  const files = await filesIn(await w.download(author, await w.wholeCourse(author)));
  const pack = () => buildZip([...files].map(([name, data]) => ({ name, data })));
  files.set('pages/1.json', Buffer.from('{"type":"doc"'));
  const before = await kept();
  const [checked, made] = [await check(pack()), await w.send(author, pack())];
  expect(checked.status).toBe(422);
  expect(checked.body.error.details).toEqual(made.body.error.details);
  expect(checked.body.error.details[0].path).toContain('pages/1.json');
  expect(await kept()).toEqual(before);
});

it('refuses what an import would: no required lesson, and a file that is no course', async () => {
  const content = { kind: 'link', url: 'https://example.test/guide', completionRule: 'on_open' };
  const created = await author.call('post', '/courses', { title: 'Safety' });
  const path = `/courses/${created.body.id}/modules`;
  const items = [{ title: 'Guide', content }];
  await author.call('put', path, { revision: 0, modules: [{ title: 'Steps', items }] });
  const file = jsonIn(await filesIn(await w.download(author, created.body.id)));
  file.version = 6;
  file.modules[0].lessons[0].optional = true;
  const zip = buildZip([{ name: 'course.json', data: JSON.stringify(file) }]);
  expect((await check(zip)).status).toBe(422);
  expect((await check(buildZip([{ name: 'readme.txt', data: 'Hello' }]))).status).toBe(422);
});

it('is for whoever manages courses', async () => {
  const learner = await w.actor([]);
  const zip = buildZip([{ name: 'course.json', data: '{}' }]);
  const res = await learner.upload('/courses/import/check', zip, 'application/zip', 'post');
  expect(res.status).toBe(403);
});
