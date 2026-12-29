import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { seedCourse } from '../../__tests__/course-seeds.js';
import {
  joinGroup,
  standing,
  withStatus,
  withoutTriggers,
} from '../../__tests__/enrolment-rules.js';
import { seedGroup } from '../../__tests__/groups.js';
import { auditAbout } from '../../__tests__/people.js';
import {
  openTestDb,
  seedOrganisation,
  seedPerson,
  type OpenTestDb,
} from '../../__tests__/test-db.js';
import { type AuditActor } from '../../audit.js';
import { type DueValues } from '../../learning-paths/types.js';
import { enrolmentRuleCoverage, enrolmentRules, enrolments } from '../../schema.js';
import { changeRuleDue } from '../due.js';

const WEEK: DueValues = { kind: 'relative', days: 7 };

let t: OpenTestDb;
let org: string;
let actor: AuditActor;
let course: string;
let group: string;
let ruleId: string;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());

beforeEach(async () => {
  org = await seedOrganisation(t.db);
  actor = { id: await seedPerson(t.db, org), organisationId: org, requestId: null };
  course = await seedCourse(t.db, org);
  group = await seedGroup(t.db, org);
  await joins();
  const [rule] = await t.db
    .insert(enrolmentRules)
    .values({ organisationId: org, courseId: course, kind: 'group', groupId: group, dueDays: 7 })
    .returning({ id: enrolmentRules.id });
  ruleId = rule.id;
});

const joins = async () => {
  const userId = await seedPerson(t.db, org, withStatus('active'));
  await joinGroup(t.db, { organisationId: org, userId }, group);
  return userId;
};
const save = (due: DueValues) => changeRuleDue(t.db, actor, { courseId: course, ruleId, due });
const recorded = async () =>
  (await auditAbout(t.db, course)).map(({ action, details }) => [action, details]);
const changed = (due: string) => ['enrolment_rule.due_changed', { ruleId, kind: 'group', due }];
const starts = (userId: string) =>
  t.db.$count(
    enrolmentRuleCoverage,
    and(eq(enrolmentRuleCoverage.ruleId, ruleId), eq(enrolmentRuleCoverage.userId, userId)),
  );

it('is answered when it is the same again, with no record', async () => {
  expect(await save(WEEK)).toMatchObject({ status: 'changed', rule: { due: WEEK } });
  expect(await recorded()).toEqual([]);
});

it('leaves a record at the next real change', async () => {
  await save(WEEK);
  await save({ kind: 'none' });
  await save({ kind: 'none' });
  expect(await recorded()).toEqual([changed('none')]);
});

it('still enrols somebody who was missed, and that is on record', async () => {
  let missed = '';
  await withoutTriggers(t.db, async () => {
    missed = await joins();
  });
  expect(await standing(t.db, course)).not.toContain(missed);

  await save(WEEK);

  expect(await standing(t.db, course)).toContain(missed);
  expect(await recorded()).toEqual([changed('relative')]);
});

it('still gives a due date to somebody who has the course without one, on record too', async () => {
  let missed = '';
  await withoutTriggers(t.db, async () => {
    missed = await joins();
    await t.db
      .insert(enrolments)
      .values({ organisationId: org, courseId: course, userId: missed, byHand: true });
  });
  expect(await starts(missed)).toBe(0);

  await save(WEEK);

  expect(await starts(missed)).toBe(1);
  expect(await recorded()).toEqual([changed('relative')]);
});
