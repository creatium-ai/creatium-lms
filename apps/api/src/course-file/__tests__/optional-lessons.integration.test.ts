import { Course, CourseContentForAssistant, CourseModules } from '@open-lms/contracts';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { type Actor } from '../../__tests__/world.js';
import { buildZip } from '../../scorm/package/__tests__/zip-builder.js';
import { type CourseWorld, filesIn, jsonIn, openCourseWorld } from './course-world.js';

let w: CourseWorld;
let author: Actor;
beforeAll(async () => {
  w = await openCourseWorld();
  author = await w.actor(['author']);
});
afterAll(() => w.close());

const content = { kind: 'link', url: 'https://example.test/guide', completionRule: 'on_open' };
const guide = { title: 'Guide', content };
const extra = { title: 'Practice', content, optional: true };
const path = (id: string) => '/courses/' + id;
const save = (id: string, revision: number, items: object[]) =>
  author.call('put', path(id) + '/modules', { revision, modules: [{ title: 'Steps', items }] });

async function draft() {
  const { id } = Course.parse((await author.call('post', '/courses', { title: 'Safety' })).body);
  const response = await save(id, 0, [guide, extra]);
  expect(response.status).toBe(200);
  return id;
}

it('counts required lessons and preserves the mark on older saves and assistant reads', async () => {
  const id = await draft();
  const course = Course.parse((await author.call('get', path(id))).body);
  expect(course.moduleCounts).toEqual({ modules: 1, items: 1, optional: 1 });
  const read = await author.call('get', path(id) + '/content');
  const { modules } = CourseContentForAssistant.parse(read.body);
  const [first, second] = modules[0].lessons;
  expect(second.optional).toBe(true);
  const saved = await save(id, 1, [
    { ...guide, id: first.id },
    { ...guide, id: second.id },
  ]);
  expect(CourseModules.parse(saved.body).modules[0].items[1].optional).toBe(true);
});

it('checks the revision first and refuses an all-optional draft', async () => {
  const id = await draft();
  expect((await save(id, 0, [extra])).body.error.code).toBe('modules_changed');
  const refused = await save(id, 1, [extra]);
  expect(refused.status).toBe(409);
  expect(refused.body.error.message).toContain('at least one required lesson');
});

it('round trips optional lessons and refuses files without required work', async () => {
  const zip = await w.download(author, await draft());
  const file = jsonIn(await filesIn(zip));
  expect(file.version).toBe(6);
  expect(file.modules[0].lessons[1].optional).toBe(true);
  const { course } = await w.bringIn(author, zip);
  expect(course.moduleCounts?.items).toBe(1);
  expect(jsonIn(await filesIn(await w.download(author, course.id)))).toEqual(file);
  file.modules[0].lessons[0].optional = true;
  const invalid = buildZip([{ name: 'course.json', data: JSON.stringify(file) }]);
  expect((await w.send(author, invalid)).status).toBe(422);
});
