import { and, eq, like } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { seedCourse } from '../../__tests__/course-seeds.js';
import {
  applyAll,
  enrolmentOf,
  finishCourse,
  joinGroup,
  leaveGroup,
  standing,
} from '../../__tests__/enrolment-rules.js';
import { seedGroup } from '../../__tests__/groups.js';
import { dbNow, hoursFrom } from '../../__tests__/learning-paths.js';
import {
  openTestDb,
  seedOrganisation,
  seedPerson,
  seedUnit,
  type OpenTestDb,
} from '../../__tests__/test-db.js';
import { type AuditActor } from '../../audit.js';
import {
  deleteCourse,
  findMyCourse,
  renameCourseCategory,
  restoreCourse,
  setPublished,
  updateCourse,
} from '../../courses/index.js';
import {
  changeRuleDue,
  createEnrolmentRule,
  deleteEnrolmentRule,
  listEnrolmentRules,
} from '../../enrolment-rules/index.js';
import { deleteGroup } from '../../groups/index.js';
import { deleteUnit } from '../../org-units-delete.js';
import * as schema from '../../schema.js';
import {
  countCategoryRule,
  createCategoryRule,
  deleteCategoryRule,
  listCategoryRules,
  type CategoryTarget,
} from '../index.js';

const NOTHING = { enrolled: 0, restored: 0, removed: 0 };
const UNKNOWN = '0b8f6a0e-6a55-4d0e-9d55-0d0f5f8f6a01';

let t: OpenTestDb;
let org: string;
let actor: AuditActor;
let group: string;
let member: string;
let team: CategoryTarget;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());

beforeEach(async () => {
  org = await seedOrganisation(t.db);
  actor = { id: null, organisationId: org, requestId: 'req-category' };
  group = await seedGroup(t.db, org);
  member = await seedPerson(t.db, org, { status: 'active' });
  await joinGroup(t.db, { organisationId: org, userId: member }, group);
  team = { kind: 'group', groupId: group };
});

const course = (category: string | null, published = true) =>
  seedCourse(t.db, org, { category, published });
const create = (category = 'Safety', due = {}, target = team) =>
  createCategoryRule(t.db, actor, { category, target, ...due });
const made = async (category = 'Safety', due = {}) => {
  const result = await create(category, due);
  return 'rule' in result ? result.rule.id : '';
};
const rulesOf = async (courseId: string) =>
  (await listEnrolmentRules(t.db, { organisationId: org, courseId, limit: 10 }))?.items ?? [];
const records = () =>
  t.db
    .select({ action: schema.auditEvents.action, details: schema.auditEvents.details })
    .from(schema.auditEvents)
    .where(
      and(
        eq(schema.auditEvents.organisationId, org),
        like(schema.auditEvents.action, 'enrolment_rule.category%'),
      ),
    );

describe('a rule that gives a category', () => {
  it('gives its published courses now, and no others', async () => {
    const [one, two] = [await course('Safety'), await course('safety')];
    const others = [
      await course('Safety', false),
      await course('Safety / Fire'),
      await course(null),
    ];
    const outsider = await seedPerson(t.db, org, { status: 'active' });

    expect(await create('SAFETY')).toMatchObject({
      status: 'created',
      rule: { category: 'Safety', courses: 2, due: { kind: 'none' }, target: { groupId: group } },
    });

    for (const id of [one, two]) {
      expect(await standing(t.db, id)).toEqual([member]);
    }
    for (const id of others) {
      expect(await standing(t.db, id)).toEqual([]);
    }
    expect(await enrolmentOf(t.db, outsider, one)).toBeUndefined();
    expect(await applyAll(t.db, org)).toEqual(NOTHING);
    expect(await records()).toEqual([
      {
        action: 'enrolment_rule.category_added',
        details: { category: 'Safety', kind: 'group' },
      },
    ]);
  });

  it('gives a course that is published in it later, or moves to it', async () => {
    await course('Safety');
    const [draft, other] = [await course('Safety', false), await course('Sales')];
    await create();

    await setPublished(t.db, actor, draft, true);
    await updateCourse(t.db, actor, other, { category: 'Safety' });

    expect(await standing(t.db, draft)).toEqual([member]);
    expect(await standing(t.db, other)).toEqual([member]);
  });

  it('gives each of them to somebody who joins the group later', async () => {
    const one = await course('Safety');
    await create();
    const late = await seedPerson(t.db, org, { status: 'active' });
    await joinGroup(t.db, { organisationId: org, userId: late }, group);
    expect(await standing(t.db, one)).toEqual([member, late].sort());
  });

  it('takes a course that moves out of it, but never what was completed', async () => {
    const one = await course('Safety');
    await course('Safety');
    await create();
    await finishCourse(t.db, { organisationId: org, userId: member, courseId: one });

    await updateCourse(t.db, actor, one, { category: 'Sales' });

    const row = await enrolmentOf(t.db, member, one);
    expect(row.removedAt).not.toBeNull();
    expect(row.completedAt).not.toBeNull();
    expect(await rulesOf(one)).toEqual([]);
  });

  it('keeps a course that is a draft again, as every rule does', async () => {
    const one = await course('Safety');
    await create();
    await setPublished(t.db, actor, one, false);
    expect(await standing(t.db, one)).toEqual([member]);
    await setPublished(t.db, actor, one, true);
    expect(await rulesOf(one)).toHaveLength(1);
  });

  it('keeps its people when it moves as a draft to a category they have too', async () => {
    const [one, next] = [await course('Safety'), await course(null)];
    await course('Sales');
    await create('Safety');
    await create('Sales');
    const after = { kind: 'course', afterCourseId: one, enrolled: true } as const;
    await createEnrolmentRule(t.db, actor, { courseId: next, target: after });
    const before = [await enrolmentOf(t.db, member, one), await enrolmentOf(t.db, member, next)];
    await setPublished(t.db, actor, one, false);

    await updateCourse(t.db, actor, one, { category: 'Sales' });

    const now = [await enrolmentOf(t.db, member, one), await enrolmentOf(t.db, member, next)];
    expect(now).toEqual(before);
    expect(await rulesOf(one)).toMatchObject([{ category: 'Sales' }]);
    await setPublished(t.db, actor, one, true);
    expect(await rulesOf(one)).toHaveLength(1);
  });

  it('gives nobody a draft that moves and never had its people', async () => {
    const draft = await course('Safety', false);
    await course('Sales');
    await create('Sales');
    await updateCourse(t.db, actor, draft, { category: 'Sales' });
    expect(await standing(t.db, draft)).toEqual([]);
  });

  it('takes a draft that moves to a category of nobody', async () => {
    const one = await course('Safety');
    await create();
    await setPublished(t.db, actor, one, false);
    await updateCourse(t.db, actor, one, { category: 'Sales' });
    expect(await standing(t.db, one)).toEqual([]);
  });

  it('gives a deleted course again once it is restored and published', async () => {
    const one = await course('Safety');
    await course('Safety');
    await leaveGroup(t.db, member, group); // a course somebody was enrolled in is not deleted
    await create();
    expect(await deleteCourse(t.db, actor, one)).toBe('deleted');
    await restoreCourse(t.db, actor, one);
    expect(await rulesOf(one)).toEqual([]);
    await setPublished(t.db, actor, one, true);
    expect(await rulesOf(one)).toMatchObject([{ category: 'Safety' }]);
  });

  it('takes its courses back when it goes, and leaves what else gives them', async () => {
    const [one, two] = [await course('Safety'), await course('Safety')];
    await createEnrolmentRule(t.db, actor, { courseId: two, target: team });
    const id = await made();
    expect(await rulesOf(two)).toHaveLength(2);

    expect(await deleteCategoryRule(t.db, actor, id)).toBe('deleted');

    expect(await standing(t.db, one)).toEqual([]);
    expect(await standing(t.db, two)).toEqual([member]);
    expect((await records()).map(({ action }) => action).sort()).toEqual([
      'enrolment_rule.category_added',
      'enrolment_rule.category_removed',
    ]);
    expect(await deleteCategoryRule(t.db, actor, id)).toBe('not_found');
  });

  it('gives its due date to each course', async () => {
    const one = await course('Safety');
    await create('Safety', { due: { kind: 'relative', days: 7 } });
    expect((await rulesOf(one))[0]).toMatchObject({
      category: 'Safety',
      due: { kind: 'relative', days: 7 },
    });
  });

  it('does not give a fixed date that has passed to who gets a course after it', async () => {
    const one = await course('Safety');
    const now = await dbNow(t.db);
    await create('Safety', { due: { kind: 'fixed', at: hoursFrom(now, 24) } });
    // Three days go by.
    const passed = hoursFrom(now, -48);
    const { categoryRules, enrolmentRules, enrolmentRuleCoverage: coverage } = schema;
    const past = { dueAt: passed };
    await t.db.update(categoryRules).set(past).where(eq(categoryRules.organisationId, org));
    await t.db.update(enrolmentRules).set(past).where(eq(enrolmentRules.organisationId, org));
    await t.db
      .update(coverage)
      .set({ since: hoursFrom(now, -72) })
      .where(eq(coverage.organisationId, org));
    const late = await seedPerson(t.db, org, { status: 'active' });
    await joinGroup(t.db, { organisationId: org, userId: late }, group);
    const added = await course('Safety');

    const dueOf = async (userId: string, courseId: string) => {
      const found = await findMyCourse(t.db, { organisationId: org, userId, courseId });
      return 'course' in found ? found.course.dueAt : found.status;
    };
    expect(await dueOf(member, one)).toEqual(passed);
    expect(await dueOf(late, one)).toBeNull();
    expect(await dueOf(member, added)).toBeNull();
    expect(await dueOf(late, added)).toBeNull();
  });
});

describe('the rule of a course that comes from its category', () => {
  it('is neither removed nor changed on the course', async () => {
    const courseId = await course('Safety');
    await create();
    const [{ id: ruleId }] = await rulesOf(courseId);
    expect(await deleteEnrolmentRule(t.db, actor, { courseId, ruleId })).toBe('by_category');
    const due = { kind: 'relative', days: 3 } as const;
    expect(await changeRuleDue(t.db, actor, { courseId, ruleId, due })).toEqual({
      status: 'by_category',
    });
    expect(await standing(t.db, courseId)).toEqual([member]);
  });
});

describe('saving a rule for a category', () => {
  it('again changes nothing, and with another due date is refused', async () => {
    await course('Safety');
    await create();
    expect(await create('safety')).toMatchObject({ status: 'exists' });
    expect(await create('Safety', { due: { kind: 'relative', days: 7 } })).toEqual({
      status: 'differs',
    });
    expect(await records()).toHaveLength(1);
  });

  it('is refused for a category, a group or a date that is not there', async () => {
    await course('Safety');
    expect(await create('Sales')).toEqual({ status: 'category_not_found' });
    expect(await create('Safety', {}, { kind: 'group', groupId: UNKNOWN })).toEqual({
      status: 'target_not_found',
    });
    const past = { due: { kind: 'fixed', at: new Date('2020-01-01') } };
    expect(await create('Safety', past)).toEqual({ status: 'due_passed' });
  });

  it('is counted before, without writing anything', async () => {
    const one = await course('Safety');
    await course('Safety', false);
    const ask = () => countCategoryRule(t.db, org, { category: 'safety', target: team });
    expect(await ask()).toEqual({ status: 'counted', courses: 1, people: 1 });
    expect(await standing(t.db, one)).toEqual([]);
    await create();
    expect(await ask()).toMatchObject({ assigned: { due: { kind: 'none' } } });
  });
});

describe('another name for a category', () => {
  const rename = (from: string, to: string, merge = false) =>
    renameCourseCategory(t.db, actor, { from, to, merge });

  it('takes the rule along, and nobody loses a course', async () => {
    const one = await course('Safety');
    const id = await made();
    const before = await enrolmentOf(t.db, member, one);
    await rename('Safety', 'Security');
    expect(await enrolmentOf(t.db, member, one)).toEqual(before);
    const page = await listCategoryRules(t.db, { organisationId: org, limit: 10 });
    expect(page.items).toMatchObject([{ id, category: 'Security', courses: 1 }]);
    expect(await standing(t.db, await course('Security'))).toEqual([member]);
  });

  it('makes one rule of two for the same people', async () => {
    const [one, two] = [await course('Safety'), await course('Security')];
    await create('Safety');
    await create('Security');
    await rename('Safety', 'Security', true);
    const page = await listCategoryRules(t.db, { organisationId: org, limit: 10 });
    expect(page.items).toMatchObject([{ category: 'Security', courses: 2 }]);
    for (const id of [one, two]) {
      expect(await standing(t.db, id)).toEqual([member]);
      expect(await rulesOf(id)).toHaveLength(1);
    }
  });
});

describe('two categories that become one', () => {
  it('keep the people of a draft', async () => {
    const draft = await course('Safety');
    await course('Security');
    await create('Safety');
    await create('Security');
    const before = await enrolmentOf(t.db, member, draft);
    await setPublished(t.db, actor, draft, false);
    await renameCourseCategory(t.db, actor, { from: 'Safety', to: 'Security', merge: true });
    expect(await enrolmentOf(t.db, member, draft)).toEqual(before);
    expect(await rulesOf(draft)).toMatchObject([{ category: 'Security' }]);
  });
});

describe('what a category is assigned to', () => {
  it('keeps its group and its team from being deleted', async () => {
    await course('Safety');
    const unit = await seedUnit(t.db, org);
    await create();
    await create('Safety', {}, { kind: 'unit', orgUnitId: unit, includeDescendants: true });
    expect(await deleteGroup(t.db, org, group)).toBe('in_use');
    expect(await deleteUnit(t.db, actor, unit)).toMatchObject({
      refused: 'in_use',
      inUse: { rules: 1 },
    });
  });
});

describe('another company', () => {
  it('gets nothing, and can neither see nor remove the rule', async () => {
    const theirs = await seedOrganisation(t.db);
    const courseId = await seedCourse(t.db, theirs, { category: 'Safety' });
    await course('Safety');
    const id = await made();
    await create('Safety', {}, { kind: 'organisation' });
    const stranger = { ...actor, organisationId: theirs };

    expect(await standing(t.db, courseId)).toEqual([]);
    expect((await listCategoryRules(t.db, { organisationId: theirs, limit: 10 })).items).toEqual(
      [],
    );
    expect(await deleteCategoryRule(t.db, stranger, id)).toBe('not_found');
    expect(await createCategoryRule(t.db, stranger, { category: 'Safety', target: team })).toEqual({
      status: 'target_not_found',
    });
  });
});
