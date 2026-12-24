import { afterAll, beforeAll, expect, it } from 'vitest';
import { auditAbout, seedActor } from '../../__tests__/people.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../__tests__/test-db.js';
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
  expect(first).toMatchObject({ organisationId: actor.organisationId, contentUrl: PAGE });
  const actions = async () => (await auditAbout(t.db, first.id)).map(({ action }) => action).sort();
  expect(await actions()).toEqual(['course.created', 'course.published']);

  expect(await deleteCourse(t.db, actor, first.id)).toBe('deleted');
  expect((await add()).id).toBe(first.id);
  expect(await actions()).toHaveLength(5);
});
