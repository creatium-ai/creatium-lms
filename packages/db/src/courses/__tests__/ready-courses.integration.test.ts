import { asc, eq } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { seedActor } from '../../__tests__/people.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../__tests__/test-db.js';
import { type AuditActor } from '../../audit.js';
import * as schema from '../../schema.js';
import { deleteCourse } from '../delete.js';
import { publishModules } from '../modules/publish.js';
import { addReadyCourses, type ReadyCourse, type ReadyItem } from '../ready-courses.js';

const { courseItems, courses, libraryItems } = schema;
const CHECK = 'https://example.org/check';
const item = (type: ReadyItem['type'], title: string, url: string) => ({
  type,
  title,
  description: null,
  url,
});
const FIRST: ReadyCourse = {
  title: 'Fire safety',
  description: 'What to do when the alarm goes.',
  category: 'Safety',
  objectives: ['Find the nearest exit'],
  modules: [
    { title: 'Before', items: [item('assessment', 'First quiz', CHECK)] },
    {
      title: 'Lessons',
      items: [{ ...item('video', 'The alarm', 'https://example.org/alarm'), openIn: 'frame' }],
    },
    { title: 'After', items: [item('assessment', 'Last quiz', CHECK)] },
  ],
};
const SECOND: ReadyCourse = { ...FIRST, title: 'First aid', modules: [FIRST.modules[1]] };
let t: OpenTestDb;
let actor: AuditActor;

beforeAll(async () => {
  t = await openTestDb();
  actor = await seedActor(t.db, await seedOrganisation(t.db), 'author');
});
afterAll(() => t.close());

const add = () => addReadyCourses(t.db, actor, [FIRST, SECOND]);
const all = (table: typeof courses | typeof libraryItems) =>
  t.db.select().from(table).where(eq(table.organisationId, actor.organisationId));

it('makes every course once from two clicks, and answers the first', async () => {
  const [one, other] = await Promise.all([add(), add()]);
  expect(other).toEqual(one);
  expect(one).toMatchObject({ title: 'Fire safety', category: 'Safety', published: true });
  expect(one.objectives).toEqual(['Find the nearest exit']);
  expect(await all(courses)).toHaveLength(2);

  const { title, kind, activity, openIn, libraryItemId: from } = courseItems;
  const items = await t.db
    .select({ title, kind, activity, openIn, from })
    .from(courseItems)
    .innerJoin(schema.courseModules, eq(schema.courseModules.id, courseItems.moduleId))
    .where(eq(courseItems.courseId, one.id))
    .orderBy(asc(schema.courseModules.position));
  expect(items.map(({ title }) => title)).toEqual(['First quiz', 'The alarm', 'Last quiz']);
  expect(items.every(({ kind }) => kind === 'link')).toBe(true);
  expect(items.map((one) => [one.activity, one.openIn])).toEqual([
    ['assessment', 'tab'],
    ['video', 'frame'],
    ['assessment', 'tab'],
  ]);
  // The same address is one thing in the library, however often it is used.
  expect(items[0].from).toBe(items[2].from);
  expect(await all(libraryItems)).toHaveLength(2);
  expect((await publishModules(t.db, actor, one.id)).status).toBe('updated');
});

it('leaves a renamed course alone, and brings a deleted one back', async () => {
  const { id } = await add();
  await t.db.update(courses).set({ title: 'Our fire drill' }).where(eq(courses.id, id));
  expect((await add()).title).toBe('Our fire drill');
  expect(await deleteCourse(t.db, actor, id)).toBe('deleted');
  expect(await add()).toMatchObject({ id, title: 'Fire safety' });
  expect(await all(courses)).toHaveLength(2);
  expect(await all(libraryItems)).toHaveLength(2);
});

it('adds none of them when one cannot be kept', async () => {
  const other = await seedActor(t.db, await seedOrganisation(t.db), 'author');
  const broken = { ...SECOND, title: '' };
  await expect(addReadyCourses(t.db, other, [FIRST, broken])).rejects.toThrow();
  const left = await t.db
    .select()
    .from(courses)
    .where(eq(courses.organisationId, other.organisationId));
  expect(left).toEqual([]);
});
