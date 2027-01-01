import { Course, CourseModules, MyOutline } from '@open-lms/contracts';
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

const content = { kind: 'link', url: 'https://example.test/guide', completionRule: 'on_open' };
const titled = (title: string) => ({ title, content });

beforeAll(async () => {
  w = await openCourseWorld();
  author = await w.actor(['author']);
  learner = await w.actor(['learner']);
});
afterAll(() => w.close());

interface Openings {
  /** Of Crossing, and of the module Later. */
  lesson?: unknown;
  module?: unknown;
  /** Of Guide, the first lesson. */
  first?: unknown;
}

/** The course as it is read, with these openings. */
const save = ({ lesson, module, first }: Openings, as = author) => {
  const own = [first, lesson, undefined];
  let place = 0;
  return as.call('put', `/courses/${courseId}/modules`, {
    revision: read.revision,
    modules: read.modules.map(({ id, title, items }, at) => ({
      ...{ id, title, ...(at === 1 && { opens: module }) },
      items: items.map((item) => ({ id: item.id, title: item.title, opens: own[place++] })),
    })),
  });
};
const all = (...conditions: unknown[]) => ({ when: { match: 'all', conditions } });
const ids = () => read.modules.flatMap(({ items }) => items.map(({ id }) => id));

beforeEach(async () => {
  const made = await author.call('post', '/courses', { title: 'Road safety' });
  courseId = Course.parse(made.body).id;
  const saved = await author.call('put', `/courses/${courseId}/modules`, {
    revision: 0,
    modules: [
      { title: 'Start', items: [titled('Guide'), titled('Crossing')] },
      { title: 'Later', items: [titled('Practice')] },
    ],
  });
  expect(saved.status).toBe(200);
  read = CourseModules.parse(saved.body);
  expect((await author.call('post', `/courses/${courseId}/publish`, {})).status).toBe(200);
  await w.db
    .insert(schema.enrolments)
    .values({ organisationId: author.organisationId, userId: learner.id, courseId });
});

it('a learner reads what opens a lesson, and opens it after that', async () => {
  const [guide, crossing, practice] = ids();
  const openings = { lesson: all({ lesson: guide }), module: all({ module: read.modules[0].id }) };
  expect((await save(openings)).status).toBe(200);
  const path = `/me/courses/${courseId}`;
  const launch = (id: string) => learner.call('post', `${path}/items/${id}/launch`, {});
  const waits = async () => {
    const { modules } = MyOutline.parse((await learner.call('get', `${path}/outline`)).body);
    return modules.flatMap(({ items }) => items.map(({ opensAfter }) => opensAfter));
  };

  const [open, second, third] = await waits();
  expect(open).toBeUndefined();
  expect(second).toMatchObject({ id: guide, title: 'Guide' });
  expect(second).not.toHaveProperty('condition');
  expect(third?.condition).toBe('you finish the module "Start"');
  for (const id of [crossing, practice]) {
    const refused = await launch(id);
    expect([refused.status, refused.body.error.code]).toEqual([409, 'opens_after']);
  }
  // A page that is done once it is opened.
  expect((await launch(guide)).status).toBe(200);
  expect((await launch(crossing)).status).toBe(200);
  expect(await waits()).toEqual([undefined, undefined, undefined]);
});

describe('an author', () => {
  it('reads what was saved, keeps it in a save without it, and takes it away with null', async () => {
    const opens = { afterDays: 2, ...all({ lesson: ids()[0] }) };
    read = CourseModules.parse((await save({ lesson: opens })).body);
    expect(read.modules[0].items[1].opens).toEqual(opens);
    read = CourseModules.parse((await save({})).body);
    expect(read.modules[0].items[1].opens).toEqual(opens);
    read = CourseModules.parse((await save({ lesson: null })).body);
    expect(read.modules[0].items[1]).not.toHaveProperty('opens');
  });

  it('cannot save lessons that wait for each other', async () => {
    const [guide, crossing] = ids();
    const refused = await save({
      first: all({ lesson: crossing }),
      lesson: all({ lesson: guide }),
    });
    expect(refused.status).toBe(409);
    expect(JSON.stringify(refused.body.error)).toContain('"opens"');
  });

  it('cannot name a lesson of another course', async () => {
    const other = '11111111-1111-4111-8111-111111111111';
    expect((await save({ lesson: all({ lesson: other }) })).status).toBe(404);
  });

  it.each([
    { when: { match: 'all', conditions: [] } },
    { when: { match: 'some', conditions: [{ lesson: '11111111-1111-4111-8111-111111111111' }] } },
    all({ lesson: '11111111-1111-4111-8111-111111111111', percent: 101 }),
    all({ module: '11111111-1111-4111-8111-111111111111', percent: 50 }),
  ])('cannot save %j', async (opens) => {
    expect((await save({ lesson: opens })).status).toBe(400);
  });

  it('gets the same from the file of the course, by number and not by id', async () => {
    const [guide] = ids();
    const openings = {
      lesson: all({ lesson: guide }),
      module: { afterDays: 7, ...all({ module: read.modules[0].id }) },
    };
    expect((await save(openings)).status).toBe(200);
    const file = jsonIn(await filesIn(await w.download(author, courseId)));
    expect(file).toMatchObject({
      version: 14,
      modules: [
        { lessons: [{}, { opens: all({ lesson: 1 }) }] },
        { opens: { afterDays: 7, ...all({ module: 1 }) } },
      ],
    });
    expect(JSON.stringify(file)).not.toContain(guide);
    const zip = buildZip([{ name: 'course.json', data: JSON.stringify(file) }]);
    const { course } = await w.bringIn(author, zip);
    expect(jsonIn(await filesIn(await w.download(author, course.id)))).toEqual(file);
  });
});

it('a learner cannot set what comes first', async () => {
  expect((await save({ lesson: all({ lesson: ids()[0] }) }, learner)).status).toBe(403);
});
