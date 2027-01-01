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
let admin: Actor;
/** May write courses, and sees nobody. */
let author: Actor;
let learner: Actor;
let group: string;
let field: { id: string; options: { id: string }[] };
let courseId: string;
let read: CourseModules;

const GROUP = 'Night shift';
const FIELD = 'Workplace';
const content = { kind: 'link', url: 'https://example.test/guide', completionRule: 'on_open' };

beforeAll(async () => {
  w = await openCourseWorld();
  admin = await w.actor(['admin']);
  author = await w.actor(['author']);
  learner = await w.actor(['learner']);
  const { organisationId } = admin;
  const [made] = await w.db
    .insert(schema.groups)
    .values({ organisationId, name: GROUP })
    .returning();
  group = made.id;
  const about = { organisationId, about: 'person' as const, name: FIELD, position: 0 };
  const [list] = await w.db
    .insert(schema.ownFields)
    .values({ ...about, kind: 'choice' })
    .returning();
  const options = await w.db
    .insert(schema.ownFieldOptions)
    .values({ organisationId, fieldId: list.id, name: 'Berlin', position: 0 })
    .returning();
  field = { id: list.id, options };
});
afterAll(() => w.close());

const isFor = (...conditions: unknown[]) => ({ match: 'any', conditions });
/** The course as it is read, with this on its second lesson. */
const save = (as: Actor, lesson: object) =>
  as.call('put', `/courses/${courseId}/modules`, {
    revision: read.revision,
    modules: read.modules.map(({ id, title, items }) => ({
      ...{ id, title },
      items: items.map((item, at) => ({
        ...{ id: item.id, title: item.title },
        ...(at === 1 && lesson),
      })),
    })),
  });
async function readAs(as: Actor) {
  const answer = await as.call('get', `/courses/${courseId}/modules`);
  read = CourseModules.parse(answer.body);
  return { text: JSON.stringify(answer.body), lesson: read.modules[0].items[1] };
}

beforeEach(async () => {
  const made = await author.call('post', '/courses', { title: 'Road safety' });
  courseId = Course.parse(made.body).id;
  const items = ['Guide', 'Crossing'].map((title) => ({ title, content }));
  const saved = await author.call('put', `/courses/${courseId}/modules`, {
    revision: 0,
    modules: [{ title: 'Start', items }],
  });
  expect(saved.status).toBe(200);
  read = CourseModules.parse(saved.body);
  expect((await author.call('post', `/courses/${courseId}/publish`, {})).status).toBe(200);
});

it('an admin reads the names, and an author who sees nobody reads only that there is a rule', async () => {
  const choice = field.options[0].id;
  const sent = isFor({ group }, { field: field.id, is: choice });
  const saved = await save(admin, { opensFor: sent });
  expect(saved.status).toBe(200);
  const named = isFor(
    { group, name: GROUP },
    { field: field.id, is: choice, name: FIELD, answer: 'Berlin' },
  );
  expect(CourseModules.parse(saved.body).modules[0].items[1].opensFor).toEqual(named);
  expect((await readAs(admin)).lesson.opensFor).toEqual(named);

  const { text, lesson } = await readAs(author);
  expect(lesson.opensFor).toEqual({ match: 'any', conditions: [], hidden: true });
  for (const secret of [GROUP, FIELD, 'Berlin', group, field.id, choice]) {
    expect(text).not.toContain(secret);
  }
  // Everything else stays theirs to change, and the rule stays.
  expect((await save(author, { title: 'Streets' })).status).toBe(200);
  expect((await readAs(admin)).lesson).toMatchObject({ title: 'Streets', opensFor: named });
});

it('an author who sees nobody cannot set, change or remove it', async () => {
  const refusedFor = async (opensFor: unknown) => {
    const { status, body } = await save(author, { opensFor });
    return [status, JSON.stringify(body.error).includes('"opensFor"')];
  };
  expect(await refusedFor(isFor({ group }))).toEqual([409, true]);
  expect((await save(admin, { opensFor: isFor({ group }) })).status).toBe(200);
  await readAs(author);
  expect(await refusedFor(null)).toEqual([409, true]);
});

it('a learner outside it reads one plain line, and cannot open it', async () => {
  expect((await save(admin, { opensFor: isFor({ group }) })).status).toBe(200);
  const { organisationId } = admin;
  const userId = learner.id;
  await w.db.insert(schema.enrolments).values({ organisationId, userId, courseId });
  const path = `/me/courses/${courseId}`;
  const second = async () => {
    const answer = await learner.call('get', `${path}/outline`);
    expect(JSON.stringify(answer.body)).not.toMatch(new RegExp(`${GROUP}|${group}`));
    return MyOutline.parse(answer.body).modules[0].items[1];
  };
  const { id, optional, opensAfter } = await second();
  expect(optional).toBe(true);
  expect(opensAfter).toMatchObject({ condition: 'Opens for some people', alternatives: [] });
  const launch = () => learner.call('post', `${path}/items/${id}/launch`, {});
  const refused = await launch();
  expect([refused.status, refused.body.error.code]).toEqual([409, 'opens_after']);
  expect(JSON.stringify(refused.body)).not.toContain(GROUP);
  await w.db.insert(schema.groupMembers).values({ organisationId, groupId: group, userId });
  expect((await second()).opensAfter).toBeUndefined();
  expect((await launch()).status).toBe(200);
});

it('the file of the course says nothing of it', async () => {
  expect((await save(admin, { opensFor: isFor({ group }) })).status).toBe(200);
  const file = JSON.stringify(jsonIn(await filesIn(await w.download(admin, courseId))));
  expect(file).toContain('Crossing');
  expect(file).not.toMatch(new RegExp(`opensFor|${group}`));
});
