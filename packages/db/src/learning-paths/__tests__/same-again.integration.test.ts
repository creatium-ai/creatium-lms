import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { seedCourse } from '../../__tests__/course-seeds.js';
import { joinGroup, withStatus, withoutTriggers } from '../../__tests__/enrolment-rules.js';
import { seedGroup } from '../../__tests__/groups.js';
import {
  hoursFrom,
  learnerOf,
  onPath,
  seedAssignment,
  seedPath,
} from '../../__tests__/learning-paths.js';
import { auditAbout } from '../../__tests__/people.js';
import {
  openTestDb,
  seedOrganisation,
  seedPerson,
  type OpenTestDb,
} from '../../__tests__/test-db.js';
import * as schema from '../../schema.js';
import { changeAssignmentDue } from '../assignment-change.js';
import { setPathCourses } from '../path-courses.js';
import { findPath, updatePath } from '../paths.js';
import { type DueValues, type PathActor } from '../types.js';

const { learningPaths } = schema;
const LONG_AGO = new Date('2026-01-02T03:04:05Z');
const DETAILS = { title: 'Onboarding', description: 'For the first week' };

let t: OpenTestDb;
let org: string;
let actor: PathActor;
let path: string;
let first: string;
let second: string;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());

beforeEach(async () => {
  org = await seedOrganisation(t.db);
  const admin = await seedPerson(t.db, org, withStatus('active'));
  actor = { organisationId: org, id: admin, requestId: null };
  first = await seedCourse(t.db, org);
  second = await seedCourse(t.db, org);
  path = await seedPath(t.db, org, [first, second]);
  await t.db
    .update(learningPaths)
    .set({ ...DETAILS, updatedAt: LONG_AGO })
    .where(eq(learningPaths.id, path));
});

const recorded = async () =>
  (await auditAbout(t.db, path)).map(({ action, details }) => [action, details]);
const savedAt = async () => (await findPath(t.db, org, path))?.updatedAt;

describe('the details of a path, saved as they are', () => {
  it('are answered, with no record and no new time', async () => {
    expect(await updatePath(t.db, actor, path, DETAILS)).toMatchObject(DETAILS);

    expect(await recorded()).toEqual([]);
    expect(await savedAt()).toEqual(LONG_AGO);
  });

  it('leave a record at the next real change, of only what is another', async () => {
    await updatePath(t.db, actor, path, DETAILS);
    await updatePath(t.db, actor, path, { ...DETAILS, title: 'Arrival' });

    expect(await recorded()).toEqual([['learning_path.updated', { changed: ['title'] }]]);
    expect(await savedAt()).not.toEqual(LONG_AGO);
  });

  it('count a description that is taken away as a change', async () => {
    await updatePath(t.db, actor, path, { description: null });
    await updatePath(t.db, actor, path, { description: null });

    expect(await recorded()).toEqual([['learning_path.updated', { changed: ['description'] }]]);
  });
});

describe('the courses of a path, saved as they are', () => {
  const setTo = (courseIds: string[]) =>
    setPathCourses(t.db, actor, { pathId: path, courseIds, mayEnrol: true });

  it('are answered, with no record and no new time', async () => {
    expect(await setTo([first, second])).toMatchObject({ status: 'set', unchanged: true });

    expect(await recorded()).toEqual([]);
    expect(await savedAt()).toEqual(LONG_AGO);
  });

  it('leave a record at the next real change, also when only the order is another', async () => {
    await setTo([first, second]);
    await setTo([second, first]);

    expect(await recorded()).toEqual([['learning_path.courses_set', {}]]);
    expect((await findPath(t.db, org, path))?.courses.map(({ id }) => id)).toEqual([second, first]);
  });
});

describe('the due date of an assignment, saved as it is', () => {
  const WEEK: DueValues = { kind: 'relative', days: 7 };
  let group: string;
  let assignmentId: string;

  beforeEach(async () => {
    group = await seedGroup(t.db, org);
    assignmentId = await seedAssignment(
      t.db,
      org,
      path,
      { kind: 'group', groupId: group },
      { dueDays: 7 },
    );
  });

  const save = (due: DueValues) =>
    changeAssignmentDue(t.db, actor, { pathId: path, assignmentId, due });
  const changed = (due: string) => [
    'learning_path.assignment_changed',
    { assignmentId, kind: 'group', due },
  ];
  const missed = async () => {
    const userId = await seedPerson(t.db, org, withStatus('active'));
    await withoutTriggers(t.db, () => joinGroup(t.db, { organisationId: org, userId }, group));
    expect(await onPath(t.db, path)).not.toContain(userId);
    return userId;
  };

  it('is answered, with no record', async () => {
    expect(await save(WEEK)).toMatchObject({ status: 'changed', assignment: { due: WEEK } });
    expect(await recorded()).toEqual([]);
  });

  it('still gives the path to somebody who was missed, and that is on record', async () => {
    const userId = await missed();
    await save(WEEK);

    expect(await onPath(t.db, path)).toEqual([userId]);
    expect(await recorded()).toEqual([changed('relative')]);
  });

  it('leaves a record at the next real change', async () => {
    const at = hoursFrom(new Date(), 48);
    await save(WEEK);
    await save({ kind: 'fixed', at: at.toISOString() });
    await save({ kind: 'fixed', at: at.toISOString() });

    expect(await recorded()).toEqual([changed('fixed')]);
    const userId = await missed();
    await save({ kind: 'fixed', at: at.toISOString() });
    expect((await learnerOf(t.db, path, userId)).dueAt).toEqual(at);
  });
});
