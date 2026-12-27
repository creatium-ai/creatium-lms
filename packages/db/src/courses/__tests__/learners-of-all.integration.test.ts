import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedCourse } from '../../__tests__/course-seeds.js';
import {
  openTestDb,
  seedOrganisation,
  seedPerson,
  seedUnit,
  type OpenTestDb,
} from '../../__tests__/test-db.js';
import * as schema from '../../schema.js';
import { wholeOrganisation, type UnitScope } from '../../unit-scope.js';
import { LEARNER_STATUSES } from '../learner-status.js';
import { listAllLearners, type AllLearnersRequest } from '../learners-of-all.js';
import { listCourseLearners } from '../lists.js';

const PAST = new Date('2026-01-10T00:00:00Z');
const FAR = new Date('2099-01-10T00:00:00Z');

let t: OpenTestDb;
let org: string;
let everyone: UnitScope;
/** Sales has Leeds below it. Support is beside them. */
let units: { sales: string; leeds: string; support: string };
let courses: { fire: string; privacy: string; draft: string };

interface Standing {
  due?: Date;
  done?: boolean;
  removed?: boolean;
}

async function person(displayName: string | null, email: string, unitIds: string[] = []) {
  const userId = await seedPerson(t.db, org, { displayName, email, status: 'active' });
  const placed = unitIds.map((orgUnitId) => ({ organisationId: org, orgUnitId, userId }));
  if (placed.length > 0) {
    await t.db
      .insert(schema.orgUnitMembers)
      .values(placed.map((one) => ({ ...one, source: 'manual' as const })));
  }
  return userId;
}
const enrol = (userId: string, courseId: string, is: Standing = {}) =>
  t.db.insert(schema.enrolments).values({
    organisationId: org,
    userId,
    courseId,
    dueAt: is.due,
    completedAt: is.done ? PAST : null,
    removedAt: is.removed ? PAST : null,
  });

beforeAll(async () => {
  t = await openTestDb();
  org = await seedOrganisation(t.db);
  everyone = wholeOrganisation(org);
  const sales = await seedUnit(t.db, org, { name: 'Sales' });
  units = {
    sales,
    leeds: await seedUnit(t.db, org, { name: 'Leeds', parentId: sales }),
    support: await seedUnit(t.db, org, { name: 'Support' }),
  };
  courses = {
    fire: await seedCourse(t.db, org, { title: 'Fire safety' }),
    privacy: await seedCourse(t.db, org, { title: 'Data privacy' }),
    draft: await seedCourse(t.db, org, { title: 'Not out yet', published: false }),
  };
  // In two units of the scope at once, and still one row for each course.
  const ada = await person('Ada', 'ada@example.test', [units.sales, units.leeds]);
  const cy = await person('cy', 'cy@example.test', [units.leeds, units.support]);
  const bo = await person(null, 'bo@example.test', [units.support]);
  await enrol(cy, courses.fire, { due: PAST });
  await enrol(ada, courses.fire, { due: PAST });
  await enrol(ada, courses.privacy, { due: FAR, done: true });
  await enrol(ada, courses.draft, { due: PAST });
  await enrol(bo, courses.privacy, { due: PAST });
  await enrol(bo, courses.fire, { due: PAST, removed: true });
  const other = await seedOrganisation(t.db);
  const stranger = await seedPerson(t.db, other, { displayName: 'Stranger' });
  await t.db.insert(schema.enrolments).values({
    organisationId: other,
    userId: stranger,
    courseId: await seedCourse(t.db, other),
    dueAt: PAST,
  });
});
afterAll(() => t.close());

const listed = (asked: Partial<AllLearnersRequest> = {}) =>
  listAllLearners(t.db, { scope: everyone, limit: 100, ...asked });
const said = async (asked?: Partial<AllLearnersRequest>) =>
  (await listed(asked)).map(({ displayName, email, course }) => [
    displayName ?? email,
    course.title,
  ]);

describe('the people of every course', () => {
  it('are one row for each person and course, one person after the other by name', async () => {
    expect(await said()).toEqual([
      ['Ada', 'Data privacy'],
      ['Ada', 'Fire safety'],
      ['Ada', 'Not out yet'],
      ['bo@example.test', 'Data privacy'],
      ['bo@example.test', 'Fire safety'],
      ['cy', 'Fire safety'],
    ]);
  });

  it.each(LEARNER_STATUSES)('are with "%s" the rows each course has for it', async (status) => {
    const rows = await listed({ status });
    for (const courseId of Object.values(courses)) {
      const list = await listCourseLearners(t.db, {
        scope: everyone,
        courseId,
        status,
        limit: 100,
      });
      const ofCourse = rows.filter(({ course }) => course.id === courseId);
      const byId = (a: { enrolmentId: string }, b: { enrolmentId: string }) =>
        a.enrolmentId < b.enrolmentId ? -1 : 1;
      expect(ofCourse.map(({ course: _, ...row }) => row).sort(byId)).toEqual(
        [...list!.items].sort(byId),
      );
    }
  });

  it('are with "late" exactly the rows marked late, never of a course nobody can open', async () => {
    const marked = (await listed()).filter(({ overdue }) => overdue);
    expect(await listed({ status: 'late' })).toEqual(marked);
    expect(await said({ status: 'late' })).toEqual([
      ['Ada', 'Fire safety'],
      ['bo@example.test', 'Data privacy'],
      ['cy', 'Fire safety'],
    ]);
  });

  it('are no more than asked for', async () => {
    expect(await listed({ limit: 2 })).toHaveLength(2);
  });
});

describe('the people of every course in some teams', () => {
  it('are those of the unit asked for and of the units below it', async () => {
    const names = async (unitId: string) => [
      ...new Set((await said({ unitId })).map(([name]) => name)),
    ];
    expect(await names(units.sales)).toEqual(['Ada', 'cy']);
    expect(await names(units.leeds)).toEqual(['Ada', 'cy']);
    expect(await names(units.support)).toEqual(['bo@example.test', 'cy']);
  });

  it('are only those the reader may see, whatever unit is asked for', async () => {
    const scope = { organisationId: org, units: [units.sales] };
    expect(await said({ scope, status: 'late' })).toEqual([
      ['Ada', 'Fire safety'],
      ['cy', 'Fire safety'],
    ]);
    expect(await listed({ scope, unitId: units.support })).toEqual([]);
    expect(await listed({ scope: { organisationId: org, units: [] } })).toEqual([]);
  });
});
