import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { auditAbout, seedActor } from '../../__tests__/people.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../__tests__/test-db.js';
import { courseItems } from '../../schema.js';
import { updateCourse } from '../authoring.js';
import { listCourses } from '../course-list.js';
import { deleteCourse } from '../delete.js';
import { addSampleCourse, sampleCourseId } from '../sample.js';

const PAGE = 'https://learn.example.test/entry/sample.html';
let t: OpenTestDb;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());

it('gives each organisation an id of its own, the same every time', () => {
  const [one, other] = [crypto.randomUUID(), crypto.randomUUID()];
  expect(sampleCourseId(one)).toBe(sampleCourseId(one));
  expect(sampleCourseId(one)).not.toBe(sampleCourseId(other));
  expect(sampleCourseId(one)).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-[89ab][0-9a-f]{3}-/);
});

it('makes one course from two clicks, and records it once', async () => {
  const actor = await seedActor(t.db, await seedOrganisation(t.db), 'author');
  const add = () => addSampleCourse(t.db, actor, PAGE);
  const [first, second] = await Promise.all([add(), add()]);
  expect(second).toEqual(first);
  expect(first).toMatchObject({ organisationId: actor.organisationId, hasModules: true });
  const lessons = await t.db.select().from(courseItems).where(eq(courseItems.courseId, first.id));
  expect(lessons).toMatchObject([
    { kind: 'link', contentUrl: PAGE, completionRule: 'on_confirm', removedAt: null },
  ]);
  const actions = async () => (await auditAbout(t.db, first.id)).map(({ action }) => action).sort();
  expect(await actions()).toEqual(['course.created', 'course.published']);

  expect(await deleteCourse(t.db, actor, first.id)).toBe('deleted');
  expect((await add()).id).toBe(first.id);
  expect(await actions()).toEqual([
    'course.created',
    'course.deleted',
    'course.published',
    'course.published',
    'course.restored',
  ]);
});

it('comes back as its author left it when it is asked for after it was deleted', async () => {
  const actor = await seedActor(t.db, await seedOrganisation(t.db), 'author');
  const { id } = await addSampleCourse(t.db, actor, PAGE);
  await updateCourse(t.db, actor, id, { title: 'Ours now' });
  await t.db.update(courseItems).set({ title: 'Our lesson' }).where(eq(courseItems.courseId, id));
  await deleteCourse(t.db, actor, id);
  const back = await addSampleCourse(t.db, actor, PAGE);
  expect(back).toMatchObject({ id, title: 'Ours now', published: true, deletedAt: null });
  const lessons = await t.db.select().from(courseItems).where(eq(courseItems.courseId, id));
  expect(lessons).toMatchObject([{ title: 'Our lesson' }]);
});

// The admin's list asks for these only: a course that is one link shows in the library.
it('is in the list of courses', async () => {
  const actor = await seedActor(t.db, await seedOrganisation(t.db), 'author');
  const { id } = await addSampleCourse(t.db, actor, PAGE);
  const { organisationId } = actor;
  const { items } = await listCourses(t.db, { organisationId, single: false, limit: 10 });
  expect(items.map((course) => course.id)).toEqual([id]);
});
