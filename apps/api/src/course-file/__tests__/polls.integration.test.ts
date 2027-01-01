import { Course, CourseModules } from '@open-lms/contracts';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { type Actor } from '../../__tests__/world.js';
import { type CourseWorld, filesIn, jsonIn, openCourseWorld } from './course-world.js';

let w: CourseWorld;
let author: Actor;
beforeAll(async () => {
  w = await openCourseWorld();
  author = await w.actor(['author']);
});
afterAll(() => w.close());

it('takes a poll along in the file of its course, with new ids for its answers', async () => {
  const { id } = Course.parse((await author.call('post', '/courses', { title: 'Calls' })).body);
  const content = {
    kind: 'poll',
    question: 'What would help you most?',
    options: [{ text: 'Practice' }, { text: 'A checklist' }],
    many: true,
    showResults: 'never',
    withNames: true,
  };
  const modules = [{ title: 'Start', items: [{ title: 'Your say', content }] }];
  expect(
    (await author.call('put', `/courses/${id}/modules`, { revision: 0, modules })).status,
  ).toBe(200);
  const zip = await w.download(author, id);
  const file = jsonIn(await filesIn(zip));
  expect(file.version).toBe(10);
  const { course } = await w.bringIn(author, zip);
  expect(jsonIn(await filesIn(await w.download(author, course.id)))).toEqual(file);

  const pollIn = async (courseId: string) => {
    const read = await author.call('get', `/courses/${courseId}/modules`);
    const [item] = CourseModules.parse(read.body).modules[0].items;
    return item.content?.kind === 'poll' ? item.content : undefined;
  };
  const [was, now] = [await pollIn(id), await pollIn(course.id)];
  const words = (poll: typeof was) => poll && { ...poll, options: poll.options.map((o) => o.text) };
  expect(words(now)).toEqual(words(was));
  expect(now?.options.map((o) => o.id)).not.toEqual(was?.options.map((o) => o.id));
});
