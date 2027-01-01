import { Course, CourseContentForAssistant, CourseModules, MyOutline } from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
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

const AT = '2095-01-05T14:00:00.000Z';
const DAY = { at: AT };
const WEEK = { afterDays: 7 };
const content = { kind: 'link', url: 'https://example.test/guide', completionRule: 'on_open' };
const FIRST = {
  title: 'Welcome',
  items: [
    { title: 'Guide', content },
    { title: 'Crossing', content, opens: DAY },
  ],
};
const SECOND = { title: 'Later', opens: WEEK, items: [{ title: 'Practice', content }] };

beforeAll(async () => {
  w = await openCourseWorld();
  author = await w.actor(['author']);
  learner = await w.actor(['learner']);
});
afterAll(() => w.close());

const save = (modules: unknown[], revision = read.revision, as = author) =>
  as.call('put', `/courses/${courseId}/modules`, { revision, modules });

beforeEach(async () => {
  const made = await author.call('post', '/courses', { title: 'Road safety' });
  courseId = Course.parse(made.body).id;
  const saved = await author.call('put', `/courses/${courseId}/modules`, {
    revision: 0,
    modules: [FIRST, SECOND],
  });
  expect(saved.status).toBe(200);
  read = CourseModules.parse(saved.body);
  expect((await author.call('post', `/courses/${courseId}/publish`, {})).status).toBe(200);
  await w.db
    .insert(schema.enrolments)
    .values({ organisationId: author.organisationId, userId: learner.id, courseId });
});

const daysOf = (modules: readonly { opens?: unknown; items: readonly { opens?: unknown }[] }[]) =>
  modules.map(({ opens, items }) => [opens, ...items.map((item) => item.opens)]);

describe('a learner', () => {
  it('sees a closed lesson in its place with its day, and opens only the others', async () => {
    const path = `/me/courses/${courseId}`;
    const answer = await learner.call('get', `${path}/outline`);
    const outline = MyOutline.parse(answer.body);
    const [guide, dated, practice] = outline.modules.flatMap(({ items }) => items);
    expect(outline.itemCounts).toEqual({ total: 3, completed: 0 });
    expect(guide).not.toHaveProperty('opensAfter');
    const { opensAt, ...waits } = dated.opensAfter ?? {};
    expect(waits).toEqual({ id: dated.id, title: dated.title, alternatives: [] });
    expect(opensAt && new Date(opensAt)).toEqual(new Date(AT));
    expect(practice.opensAfter).toMatchObject({ id: practice.id, opensAt: expect.any(String) });

    const launch = (id: string) => learner.call('post', `${path}/items/${id}/launch`, {});
    for (const { id } of [dated, practice]) {
      const refused = await launch(id);
      expect([refused.status, refused.body.error.code]).toEqual([409, 'opens_after']);
    }
    expect((await launch(guide.id)).status).toBe(200);
  });

  it('cannot set a day', async () => {
    expect((await save([FIRST, SECOND], read.revision, learner)).status).toBe(403);
  });
});

describe('an author', () => {
  it('reads the days, keeps them in a save without them, and takes one away with null', async () => {
    expect(daysOf(read.modules)).toEqual([
      [undefined, undefined, DAY],
      [WEEK, undefined],
    ]);
    const bare = read.modules.map(({ id, title, items }) => ({
      ...{ id, title },
      items: items.map((item) => ({ id: item.id, title: item.title })),
    }));
    const kept = CourseModules.parse((await save(bare)).body);
    expect(daysOf(kept.modules)).toEqual(daysOf(read.modules));
    const [first, second] = bare;
    const open = CourseModules.parse(
      (await save([first, { ...second, opens: null }], kept.revision)).body,
    );
    expect(daysOf(open.modules)[1]).toEqual([undefined, undefined]);
  });

  it.each([
    { afterDays: 731 },
    { afterDays: -1 },
    { afterDays: 1.5 },
    { at: 'soon' },
    { at: '1999-12-31T09:00:00.000Z' },
    { ...DAY, ...WEEK },
    {},
  ])('cannot save %j', async (opens) => {
    expect((await save([{ ...FIRST, opens }])).status).toBe(400);
  });

  it('previews every lesson, with the day learners read', async () => {
    const answer = await author.call('get', `/courses/${courseId}/preview/outline`);
    const [, dated] = MyOutline.parse(answer.body).modules[0].items;
    expect(dated.opensAt && new Date(dated.opensAt)).toEqual(new Date(AT));
    expect(dated).not.toHaveProperty('opensAfter');
  });

  it('has an assistant that can tell the days', async () => {
    const answer = await author.call('get', `/courses/${courseId}/content`);
    const [first, second] = CourseContentForAssistant.parse(answer.body).modules;
    expect([first.opens, first.lessons[1].opens, second.opens]).toEqual([undefined, DAY, WEEK]);
  });

  it('gets the same days from the file of the course', async () => {
    const file = jsonIn(await filesIn(await w.download(author, courseId)));
    expect(file).toMatchObject({
      version: 8,
      modules: [{ lessons: [{}, { opens: DAY }] }, { opens: WEEK }],
    });
    const zip = buildZip([{ name: 'course.json', data: JSON.stringify(file) }]);
    const { course } = await w.bringIn(author, zip);
    expect(jsonIn(await filesIn(await w.download(author, course.id)))).toEqual(file);
  });
});
