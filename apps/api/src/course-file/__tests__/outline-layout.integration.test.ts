import { Course, MyOutline } from '@open-lms/contracts';
import { seedCourse, seedItem, seedModule } from '@open-lms/db/testing';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { type Actor } from '../../__tests__/world.js';
import { type CourseWorld, EMPTY, filesIn, jsonIn, openCourseWorld } from './course-world.js';

let w: CourseWorld;
let author: Actor;

beforeAll(async () => {
  w = await openCourseWorld();
  author = await w.actor(['author']);
});
afterAll(() => w.close());

async function exported(outlineLayout?: 'one_module' | 'lessons', hidden = false): Promise<Buffer> {
  const courseId = await seedCourse(w.db, w.org, { ...EMPTY, outlineLayout });
  const first = await seedModule(w.db, { organisationId: w.org, courseId }, 0, 'First steps');
  await seedItem(w.db, first, 0, { title: 'A site' });
  await seedItem(w.db, first, 1, { title: 'A second site', hidden });
  return w.download(author, courseId);
}

it.each(['one_module', 'lessons'] as const)('the layout %s comes along', async (layout) => {
  const zip = await exported(layout);
  expect(jsonIn(await filesIn(zip))).toMatchObject({ version: 21, outlineLayout: layout });
  const { course } = await w.bringIn(author, zip);
  expect(Course.parse(course).outlineLayout).toBe(layout);
  const outline = await author.call('get', `/courses/${course.id}/preview/outline`);
  expect(MyOutline.parse(outline.body).outlineLayout).toBe(layout);
});

it('keeps its version where a lesson is hidden too, which takes a lower one', async () => {
  const file = jsonIn(await filesIn(await exported('lessons', true)));
  expect(file).toMatchObject({ version: 21, outlineLayout: 'lessons' });
});

it('a course with the list of modules says nothing of it, so an older LMS still takes it', async () => {
  const zip = await exported();
  const file = jsonIn(await filesIn(zip));
  expect(file.version).toBe(1);
  expect(file).not.toHaveProperty('outlineLayout');
  expect((await w.bringIn(author, zip)).course).not.toHaveProperty('outlineLayout');
});
