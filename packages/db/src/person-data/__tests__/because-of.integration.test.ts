import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { seedCourse } from '../../__tests__/course-seeds.js';
import {
  finishCourse,
  joinGroup,
  joinUnit,
  seedRule,
  type RuleTargetValues,
} from '../../__tests__/enrolment-rules.js';
import { seedGroup } from '../../__tests__/groups.js';
import {
  openTestDb,
  seedOrganisation,
  seedPerson,
  seedUnit,
  type OpenTestDb,
} from '../../__tests__/test-db.js';
import { enrolmentRules } from '../../schema.js';
import { readPersonData } from '../read.js';

let t: OpenTestDb;
let organisationId: string;
let userId: string;

beforeAll(async () => {
  t = await openTestDb();
  organisationId = await seedOrganisation(t.db);
  userId = await seedPerson(t.db, organisationId, { status: 'active' });
});
afterAll(() => t.close());

async function ofGroup(): Promise<RuleTargetValues> {
  const groupId = await seedGroup(t.db, organisationId, { name: 'Night shift' });
  await joinGroup(t.db, { organisationId, userId, isOneself: true }, groupId);
  return { kind: 'group', groupId };
}

async function ofUnit(): Promise<RuleTargetValues> {
  const orgUnitId = await seedUnit(t.db, organisationId, { name: 'Bakery' });
  await joinUnit(t.db, { organisationId, userId }, orgUnitId);
  return { kind: 'unit', orgUnitId };
}

async function afterACourse(): Promise<RuleTargetValues> {
  const afterCourseId = await seedCourse(t.db, organisationId, { title: 'Sales basics' });
  await finishCourse(t.db, { organisationId, userId, courseId: afterCourseId });
  return { kind: 'course', afterCourseId };
}

it.each<[string, () => Promise<RuleTargetValues>, string]>([
  ['the group', ofGroup, 'Night shift'],
  ['the team', ofUnit, 'Bakery'],
  ['the course that comes first', afterACourse, 'Sales basics'],
  ['everyone', () => Promise.resolve({ kind: 'organisation' }), 'everyone'],
])('a person’s data names %s a rule is for', async (_what, target, name) => {
  const title = `Given to ${name}`;
  const courseId = await seedCourse(t.db, organisationId, { title });
  const rule = await seedRule(t.db, organisationId, courseId, await target());
  // Since when a rule is for somebody is only kept for a rule with a due date.
  await t.db.update(enrolmentRules).set({ dueDays: 30 }).where(eq(enrolmentRules.id, rule));

  const rows: Record<string, unknown>[] = [];
  await readPersonData(t.db, { organisationId, userId }, ({ as }, some) => {
    if (as === 'automatic_enrollments') {
      rows.push(...some);
    }
  });

  expect(rows.filter(({ course }) => course === title)).toMatchObject([{ because_of: name }]);
});
