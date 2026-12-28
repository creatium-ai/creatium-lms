import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { seedCourse } from '../../__tests__/course-seeds.js';
import { standing, withStatus } from '../../__tests__/enrolment-rules.js';
import { seedPath } from '../../__tests__/learning-paths.js';
import {
  openTestDb,
  seedOrganisation,
  seedPerson,
  type OpenTestDb,
} from '../../__tests__/test-db.js';
import { deleteCourse } from '../../courses/delete.js';
import * as schema from '../../schema.js';
import { createAssignment } from '../assignments.js';
import { setPathCourses } from '../path-courses.js';
import { findPath } from '../paths.js';
import { type PathActor } from '../types.js';

let t: OpenTestDb;
let org: string;
let actor: PathActor;
let path: string;
let first: string;
let second: string;
let third: string;
let learner: string;
/** The list both colleagues read before either of them changed it. */
let read: string[];

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(async () => {
  await t.close();
});

beforeEach(async () => {
  org = await seedOrganisation(t.db);
  const admin = await seedPerson(t.db, org, withStatus('active'));
  actor = { organisationId: org, id: admin, requestId: null };
  [first, second, third] = [
    await seedCourse(t.db, org),
    await seedCourse(t.db, org),
    await seedCourse(t.db, org),
  ];
  read = [first, second];
  path = await seedPath(t.db, org, read);
  learner = await seedPerson(t.db, org, withStatus('active'));
  const target = { kind: 'person' as const, userId: learner };
  await createAssignment(t.db, actor, { pathId: path, target, due: { kind: 'none' } });
});

const setTo = (courseIds: string[], was?: string[]) =>
  setPathCourses(t.db, actor, { pathId: path, courseIds, was, mayEnrol: true });
const listed = async () => (await findPath(t.db, org, path))?.courses.map(({ id }) => id);
const records = () => t.db.$count(schema.auditEvents, eq(schema.auditEvents.organisationId, org));

describe('a list of courses sent by someone who read it before a change', () => {
  it('takes out a course added since, when it does not say what was read', async () => {
    await setTo([first, second, third]);

    expect((await setTo([second, first])).status).toBe('set');

    expect(await standing(t.db, third)).toEqual([]);
  });

  it.each([
    ['a course was added', () => [first, second, third]],
    ['a course was taken out', () => [first]],
    ['the order changed', () => [second, first]],
  ])('is refused when %s, and changes nothing', async (_what, colleague) => {
    await setTo(colleague());
    const before = await records();

    expect(await setTo([second, third], read)).toEqual({ status: 'changed' });

    expect(await listed()).toEqual(colleague());
    expect(await records()).toBe(before);
    expect(await standing(t.db, third)).toEqual(colleague().includes(third) ? [learner] : []);
  });

  it('is taken when nothing changed since', async () => {
    expect((await setTo([second, third], read)).status).toBe('set');
    expect(await listed()).toEqual([second, third]);
  });

  it('counts ids in capitals as the same courses', async () => {
    const capitals = read.map((id) => id.toUpperCase());
    expect(capitals).not.toEqual(read);

    expect(await setTo(capitals, read)).toMatchObject({ status: 'set', unchanged: true });
    expect((await setTo([second, third], capitals)).status).toBe('set');
  });

  it('succeeds again after a lost answer, and writes nothing more', async () => {
    await setTo([second, third], read);
    const before = await records();

    expect(await setTo([second, third], read)).toMatchObject({ status: 'set', unchanged: true });

    expect(await records()).toBe(before);
  });

  it('is refused when a course of it was deleted since', async () => {
    const other = await seedPath(t.db, org, [third]);
    await deleteCourse(t.db, actor, third);

    const change = { pathId: other, courseIds: [first], was: [third], mayEnrol: true };

    expect(await setPathCourses(t.db, actor, change)).toEqual({ status: 'changed' });
  });
});
