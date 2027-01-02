import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { seedEnrolment, type SeededEnrolment } from '../../__tests__/course-seeds.js';
import {
  openTestDb,
  seedOrganisation,
  seedPerson,
  seedSkill,
  seedUnit,
  SQLSTATE,
  sqlStateOf,
  type OpenTestDb,
} from '../../__tests__/test-db.js';
import {
  auditEvents,
  courseSkills,
  enrolments,
  learnerSkillLevels,
  skillPlanEntries,
  skillPlans,
} from '../../schema.js';
import { wholeOrganisation, type UnitScope } from '../../unit-scope.js';
import { changeSkillPlan, type SkillPlanChange } from '../change.js';
import { listSkillPlans, readSkillPlan, readSkillPlanOf } from '../read.js';

let t: OpenTestDb;
let org: string;
let who: SeededEnrolment;
let reviewer: string;
let skill: string;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());
beforeEach(async () => {
  org = await seedOrganisation(t.db);
  who = await seedEnrolment(t.db, org, { title: 'Price talks' });
  reviewer = await seedPerson(t.db, org);
  skill = await seedSkill(t.db, org, 'Negotiation');
  await t.db.insert(learnerSkillLevels).values({
    organisationId: org,
    userId: who.userId,
    skillId: skill,
    level: 2,
    source: 'manual',
  });
});

const actor = (id: string) => ({ id, organisationId: org, requestId: null });
const mine = (change: SkillPlanChange, skillId = skill) =>
  changeSkillPlan(t.db, actor(who.userId), { userId: who.userId, skillId, ...change });
const review = (change: SkillPlanChange, scope: UnitScope = wholeOrganisation(org)) =>
  changeSkillPlan(t.db, actor(reviewer), { scope, userId: who.userId, skillId: skill, ...change });
const read = (limit = 50) =>
  readSkillPlan(t.db, { organisationId: org, userId: who.userId, skillId: skill }, limit);
const levels = () =>
  t.db.select().from(learnerSkillLevels).where(eq(learnerSkillLevels.organisationId, org));

describe('a skill plan', () => {
  it('is agreed on by the other side, reviewed and ended, and changes no level', async () => {
    const before = await levels();
    expect(await mine({ step: 'target', revision: 0, targetLevel: 4 })).toBe('saved');
    expect(await read()).toMatchObject({ state: 'offered', offeredByLearner: true, level: 2 });
    expect(await review({ step: 'agree', revision: 1 })).toBe('saved');
    expect(await review({ step: 'note', revision: 2, note: 'Good start' })).toBe('saved');
    expect(await review({ step: 'end', revision: 3 })).toBe('saved');

    const plan = await read();
    expect(plan).toMatchObject({ state: 'ended', targetLevel: 4, revision: 4, more: false });
    expect(plan?.entries.map(({ step, byLearner }) => [step, byLearner])).toEqual([
      ['end', false],
      ['note', false],
      ['agree', false],
      ['target', true],
    ]);
    expect(await levels()).toEqual(before);
    const events = await t.db.select().from(auditEvents).where(eq(auditEvents.organisationId, org));
    expect(events).toHaveLength(4);
    expect(events[0]).toMatchObject({
      action: 'person.skill_plan_changed',
      targetId: who.userId,
      details: {},
    });
  });

  it('needs the other side to agree again after a new target', async () => {
    await review({ step: 'target', revision: 0, targetLevel: 4 });
    expect(await review({ step: 'agree', revision: 1 })).toBe('not_now');
    expect(await mine({ step: 'target', revision: 1, targetLevel: 3 })).toBe('saved');
    expect(await mine({ step: 'agree', revision: 2 })).toBe('not_now');
    expect(await review({ step: 'agree', revision: 2 })).toBe('saved');
    expect(await read()).toMatchObject({ state: 'agreed', targetLevel: 3 });
    expect(await review({ step: 'agree', revision: 3 })).toBe('not_now');
  });

  it('takes nothing but a new target once it ended, and keeps its history', async () => {
    await review({ step: 'target', revision: 0, targetLevel: 3 });
    await review({ step: 'end', revision: 1 });
    expect(await mine({ step: 'note', revision: 2, note: 'Wait' })).toBe('not_now');
    expect(await review({ step: 'end', revision: 2 })).toBe('not_now');
    expect(await review({ step: 'target', revision: 2, targetLevel: 5 })).toBe('saved');
    expect((await read())?.entries.map(({ targetLevel }) => targetLevel)).toEqual([5, 3, 3]);
  });

  it('refuses a step made from an older plan', async () => {
    expect(await mine({ step: 'note', revision: 0, note: 'Early' })).toBe('not_now');
    await mine({ step: 'target', revision: 0, targetLevel: 4 });
    expect(await review({ step: 'target', revision: 0, targetLevel: 5 })).toBe('changed');
    expect(await read()).toMatchObject({ targetLevel: 4, revision: 1 });
  });

  it('starts only for a skill the person was scored in or needs for their job', async () => {
    const other = await seedSkill(t.db, org, 'Forecasting');
    expect(await mine({ step: 'target', revision: 0, targetLevel: 4 }, other)).toBe(
      'missing_skill',
    );
    const scope = wholeOrganisation(org);
    expect(await listSkillPlans(t.db, scope, who.userId, 10)).toEqual({
      plans: [],
      skills: [{ id: skill, name: 'Negotiation' }],
      canChange: false,
    });
    await mine({ step: 'target', revision: 0, targetLevel: 4 });
    expect(await listSkillPlans(t.db, scope, who.userId, 10)).toMatchObject({
      plans: [{ skill: { id: skill }, targetLevel: 4 }],
      skills: [],
    });
  });
});

describe('the history of a plan', () => {
  it('keeps the level and the finished courses of that day, whatever happens later', async () => {
    await t.db
      .insert(courseSkills)
      .values({ organisationId: org, courseId: who.courseId, skillId: skill });
    await t.db.update(enrolments).set({ completedAt: new Date() }).where(eq(enrolments.id, who.id));
    await mine({ step: 'target', revision: 0, targetLevel: 4 });
    await mine({ step: 'note', revision: 1, note: 'Finished it' });
    await t.db.update(enrolments).set({ removedAt: new Date() }).where(eq(enrolments.id, who.id));
    await t.db
      .update(learnerSkillLevels)
      .set({ level: 3 })
      .where(eq(learnerSkillLevels.userId, who.userId));
    expect(await read(1)).toMatchObject({
      level: 3,
      entries: [{ note: 'Finished it', level: 2, courses: ['Price talks'] }],
      more: true,
    });
  });

  it('cannot be changed', async () => {
    await mine({ step: 'target', revision: 0, targetLevel: 4 });
    const change = t.db.update(skillPlanEntries).set({ note: 'Other words' });
    expect(await sqlStateOf(change)).toBe('23001');
  });

  it('cannot be of a plan of another company', async () => {
    const elsewhere = await seedOrganisation(t.db);
    const plan = { userId: who.userId, skillId: skill, targetLevel: 4, offeredByLearner: true };
    expect(
      await sqlStateOf(t.db.insert(skillPlans).values({ ...plan, organisationId: elsewhere })),
    ).toBe(SQLSTATE.foreignKey);
  });
});

describe('a reviewer', () => {
  it('reaches nobody outside their teams, in reading or writing', async () => {
    await mine({ step: 'target', revision: 0, targetLevel: 4 });
    const unit = await seedUnit(t.db, org, { name: 'Support' });
    const scope = { organisationId: org, units: [unit] };
    expect(await review({ step: 'agree', revision: 1 }, scope)).toBe('not_found');
    expect(await listSkillPlans(t.db, scope, who.userId, 10)).toBeUndefined();
    const asked = { userId: who.userId, skillId: skill };
    expect(await readSkillPlanOf(t.db, scope, asked, 10)).toBeNull();
    const elsewhere = wholeOrganisation(await seedOrganisation(t.db));
    expect(await readSkillPlanOf(t.db, elsewhere, asked, 10)).toBeNull();
  });

  it('is never the person themselves', async () => {
    const scope = wholeOrganisation(org);
    const own = { scope, userId: reviewer, skillId: skill };
    const change = { step: 'target', revision: 0, targetLevel: 4 } as const;
    expect(await changeSkillPlan(t.db, actor(reviewer), { ...own, ...change })).toBe('own');
  });
});
