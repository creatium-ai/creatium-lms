import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { launchCmi5, seedCmi5Package } from '../../../__tests__/cmi5-seeds.js';
import { seedCourse, seedEnrolment, unnamed } from '../../../__tests__/course-seeds.js';
import { openTestDb, type OpenTestDb, seedOrganisation } from '../../../__tests__/test-db.js';
import { setPublished } from '../../authoring.js';
import { findCmi5CourseToLaunch, findCmi5CourseToJudge } from '../course.js';
import { findCmi5Session } from '../session.js';

const UNSET = { kind: null, contentUrl: null, completionRule: null, published: false };

let t: OpenTestDb;
let org: string;
beforeAll(async () => {
  t = await openTestDb();
  org = await seedOrganisation(t.db);
});
afterAll(() => t.close());

const text = [{ lang: 'en', text: 'Much to read' }];
const JUDGED = { id: 'unit', blockIds: ['outer', 'inner'] };
const LAUNCHED = {
  ...JUDGED,
  location: { kind: 'package', href: 'a "b"/é.html' },
  moveOn: 'CompletedAndPassed',
  masteryScore: 0.85,
  launchMethod: 'OwnWindow',
  launchParameters: '{"level":"\\u00e9 \\\\"}',
  entitlementKey: null,
};
const unit = {
  kind: 'au',
  title: text,
  description: text,
  objectiveIds: ['o'],
  url: 'a',
  launchable: true,
  activityType: null,
  ...LAUNCHED,
};
const course = {
  id: 'course',
  title: text,
  description: text,
  objectives: [{ id: 'o', title: text, description: text }],
  children: [unit],
  aus: [unit],
  blocks: [],
};

async function stored(structure: unknown): Promise<string> {
  const courseId = await seedCourse(t.db, org, UNSET);
  return (await seedCmi5Package(t.db, org, courseId, { structure })).id;
}

describe('what is read of a stored cmi5 course', () => {
  it('is its id and what a launch needs of its unit', async () => {
    const id = await stored(course);
    expect(await findCmi5CourseToLaunch(t.db, id)).toEqual({ id: 'course', aus: [LAUNCHED] });
  });

  it('is its id and the blocks of its unit, for statements', async () => {
    const id = await stored(course);
    expect(await findCmi5CourseToJudge(t.db, id)).toEqual({ id: 'course', aus: [JUDGED] });
  });

  it.each([
    ['two units, in their order', [unit, { ...unit, id: 'second', blockIds: [] }], 2],
    ['no unit', [], 0],
    ['no list of units', undefined, 0],
  ])('has %s', async (_, aus, count) => {
    const read = await findCmi5CourseToJudge(t.db, await stored({ ...course, aus }));
    expect(read).toEqual({
      id: 'course',
      aus: [JUDGED, { id: 'second', blockIds: [] }].slice(0, count),
    });
  });

  it('is found with a NUL in it, which the database cannot take apart', async () => {
    const id = await stored({ ...course, title: [{ lang: null, text: 'a\u0000b' }] });
    expect(await findCmi5CourseToLaunch(t.db, id)).toMatchObject({ id: 'course', aus: [LAUNCHED] });
    expect(await findCmi5CourseToJudge(t.db, id)).toMatchObject({ id: 'course', aus: [JUDGED] });
  });

  it('is nothing of it for a session, which says which package it plays', async () => {
    const enrolment = await seedEnrolment(t.db, org, UNSET);
    const { id } = await seedCmi5Package(t.db, org, enrolment.courseId, { structure: course });
    await setPublished(t.db, unnamed(org), enrolment.courseId, true);
    const { grantId } = await launchCmi5(t.db, enrolment);
    const session = await findCmi5Session(t.db, grantId);
    expect(session).toMatchObject({ packageId: id, refusal: undefined });
    expect(session).not.toHaveProperty('structure');
  });
});
