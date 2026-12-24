import { randomUUID } from 'node:crypto';
import { and, eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { seedCourse } from '../../__tests__/course-seeds.js';
import { joinGroup, leaveGroup, seedRule, withStatus } from '../../__tests__/enrolment-rules.js';
import { seedGroup } from '../../__tests__/groups.js';
import { completeCourse, dbNow, hoursFrom } from '../../__tests__/learning-paths.js';
import {
  openTestDb,
  seedOrganisation,
  seedPerson,
  type OpenTestDb,
} from '../../__tests__/test-db.js';
import { type AuditActor } from '../../audit.js';
import { changeRuleDue, createEnrolmentRule } from '../../enrolment-rules/index.js';
import * as schema from '../../schema.js';
import { changeOwnDue, enrolByHand, removeByHand } from '../enrol-by-hand.js';
import { findMyCourse } from '../my-course.js';
import { listCourseLearners } from '../lists.js';

const { courses, enrolmentRuleCoverage, enrolmentRules, enrolments } = schema;
const DAY = 24;

let t: OpenTestDb;
let org: string;
let course: string;
let someone: string;
let group: string;
let actor: AuditActor;
let now: Date;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(async () => {
  await t.close();
});
beforeEach(async () => {
  org = await seedOrganisation(t.db);
  course = await seedCourse(t.db, org);
  someone = await seedPerson(t.db, org, withStatus('active'));
  group = await seedGroup(t.db, org);
  await joinGroup(t.db, { organisationId: org, userId: someone }, group);
  actor = { id: await seedPerson(t.db, org), organisationId: org, requestId: null };
  now = await dbNow(t.db);
});

const mine = () => ({ courseId: course, userId: someone });
const row = async () => {
  const page = await listCourseLearners(t.db, {
    scope: { organisationId: org, units: 'all' },
    courseId: course,
    limit: 50,
  });
  const found = page?.items.find(({ userId }) => userId === someone);
  expect(found).toBeDefined();
  return found!;
};
const dueOf = async () => (await row()).dueAt;
const ruleFor = (values: { dueAt?: Date; dueDays?: number }) =>
  t.db
    .insert(enrolmentRules)
    .values({ organisationId: org, courseId: course, kind: 'group', groupId: group, ...values })
    .returning()
    .then(([rule]) => rule.id);
const covered = (ruleId: string) =>
  and(eq(enrolmentRuleCoverage.ruleId, ruleId), eq(enrolmentRuleCoverage.userId, someone));
const coverageOf = async (ruleId: string) =>
  (await t.db.select().from(enrolmentRuleCoverage).where(covered(ruleId)))[0];
const setCoverage = (ruleId: string, values: { since?: Date; endedAt?: Date }) =>
  t.db.update(enrolmentRuleCoverage).set(values).where(covered(ruleId));

describe('the due date of a course', () => {
  it('is none unless one was given', async () => {
    await enrolByHand(t.db, actor, mine());
    await seedRule(t.db, org, course, { kind: 'group', groupId: group });
    expect(await row()).toMatchObject({ dueAt: null, overdue: false, ownDueAt: null });
    expect(await t.db.select().from(enrolmentRuleCoverage)).toEqual([]);
  });

  it('is the earliest of the one by hand and those of the rules', async () => {
    const own = hoursFrom(now, 20 * DAY);
    await enrolByHand(t.db, actor, { ...mine(), dueAt: own });
    expect(await dueOf()).toEqual(own);
    await ruleFor({ dueAt: hoursFrom(now, 30 * DAY) });
    expect(await dueOf()).toEqual(own);
    const soon = hoursFrom(now, 5 * DAY);
    await t.db.insert(enrolmentRules).values({
      organisationId: org,
      courseId: course,
      kind: 'organisation',
      dueAt: soon,
    });
    expect(await row()).toMatchObject({ dueAt: soon, ownDueAt: own, byHand: true });
  });

  it('by days counts from when the rule began to cover the person', async () => {
    const rule = await ruleFor({ dueDays: 30 });
    const { since } = await coverageOf(rule);
    expect(await dueOf()).toEqual(hoursFrom(since, 30 * DAY));
  });

  it('is the same for the person as for the admin', async () => {
    await ruleFor({ dueDays: 30 });
    const own = await findMyCourse(t.db, { organisationId: org, ...mine() });
    expect(own).toMatchObject({ status: 'found', course: { dueAt: await dueOf() } });
  });

  it('starts today for people a rule covered before it had one', async () => {
    const rule = await seedRule(t.db, org, course, { kind: 'group', groupId: group });
    await t.db.execute(sql`update enrolments set created_at = now() - interval '90 days'`);
    const due = { kind: 'relative', days: 7 } as const;
    await changeRuleDue(t.db, actor, { courseId: course, ruleId: rule, due });
    expect(await row()).toMatchObject({ overdue: false });
    expect((await dueOf())!.getTime()).toBeGreaterThan(hoursFrom(now, 6 * DAY).getTime());
  });
});

describe('a due date when people come and go', () => {
  it('does not give a fixed date that had passed to someone who joins later', async () => {
    const rule = await ruleFor({ dueAt: hoursFrom(now, -2 * DAY) });
    expect(await row()).toMatchObject({ dueAt: null, overdue: false });
    await setCoverage(rule, { since: hoursFrom(now, -9 * DAY) });
    expect(await row()).toMatchObject({ overdue: true });
  });

  it('keeps the start for someone back within a day, and starts again after that', async () => {
    const rule = await ruleFor({ dueDays: 10 });
    const start = hoursFrom(now, -5 * DAY);
    const place = { organisationId: org, userId: someone };
    await setCoverage(rule, { since: start });
    await leaveGroup(t.db, someone, group);
    expect(await dueOf()).toBeNull();
    await joinGroup(t.db, place, group);
    expect(await dueOf()).toEqual(hoursFrom(start, 10 * DAY));
    await leaveGroup(t.db, someone, group);
    await setCoverage(rule, { endedAt: hoursFrom(now, -25) });
    await joinGroup(t.db, place, group);
    expect((await dueOf())!.getTime()).toBeGreaterThan(hoursFrom(now, 9 * DAY).getTime());
  });

  const redate = (ruleId: string, due: Parameters<typeof changeRuleDue>[2]['due']) =>
    changeRuleDue(t.db, actor, { courseId: course, ruleId, due });
  const fortnight = { kind: 'relative', days: 14 } as const;
  const expectFreshStart = async () => {
    expect(await row()).toMatchObject({ overdue: false });
    expect((await dueOf())!.getTime()).toBeGreaterThan(hoursFrom(now, 13 * DAY).getTime());
  };

  it.each([
    ['a fixed date', { dueAt: hoursFrom(new Date(), 5 * DAY) }],
    ['more days', { dueDays: 90 }],
  ])('starts everyone again when %s is changed to days', async (_was, was) => {
    const rule = await ruleFor(was);
    await setCoverage(rule, { since: hoursFrom(now, -60 * DAY) });
    await redate(rule, fortnight);
    await expectFreshStart();
  });

  it('starts everyone again when the date was taken away in between', async () => {
    const rule = await ruleFor({ dueDays: 90 });
    await setCoverage(rule, { since: hoursFrom(now, -60 * DAY) });
    await redate(rule, { kind: 'none' });
    expect(await dueOf()).toBeNull();
    await redate(rule, fortnight);
    await expectFreshStart();
  });

  it('keeps every start when the change names another course', async () => {
    const rule = await ruleFor({ dueDays: 14 });
    const { since } = await coverageOf(rule);
    const elsewhere = { courseId: randomUUID(), ruleId: rule, due: { kind: 'none' } } as const;
    expect(await changeRuleDue(t.db, actor, elsewhere)).toEqual({ status: 'not_found' });
    expect(await dueOf()).toEqual(hoursFrom(since, 14 * DAY));
  });

  it('keeps the start when the same date is saved again', async () => {
    const rule = await ruleFor({ dueDays: 14 });
    const start = hoursFrom(now, -5 * DAY);
    await setCoverage(rule, { since: start });
    await redate(rule, fortnight);
    expect(await dueOf()).toEqual(hoursFrom(start, 14 * DAY));
  });
});

describe('overdue', () => {
  const late = async () => {
    await enrolByHand(t.db, actor, mine());
    await t.db.update(enrolments).set({ dueAt: hoursFrom(now, -1) });
  };

  it('is past the date and not completed', async () => {
    await late();
    expect((await row()).overdue).toBe(true);
    await completeCourse(t.db, someone, course);
    expect((await row()).overdue).toBe(false);
    expect(await dueOf()).toEqual(hoursFrom(now, -1));
  });

  it('is never said of a course that is not published', async () => {
    await late();
    await t.db.update(courses).set({ published: false }).where(eq(courses.id, course));
    expect((await row()).overdue).toBe(false);
  });
});

describe('a due date for one person', () => {
  it('stays when they are enrolled again without one, and goes when they are removed', async () => {
    const own = hoursFrom(now, DAY);
    await enrolByHand(t.db, actor, { ...mine(), dueAt: own });
    expect(await enrolByHand(t.db, actor, mine())).toMatchObject({ changed: false });
    expect(await dueOf()).toEqual(own);
    await removeByHand(t.db, actor, mine());
    expect(await dueOf()).toBeNull();
    await enrolByHand(t.db, actor, mine());
    expect(await dueOf()).toBeNull();
  });

  it('can be changed and taken away', async () => {
    await enrolByHand(t.db, actor, mine());
    const dueAt = hoursFrom(now, DAY);
    expect(await changeOwnDue(t.db, actor, { ...mine(), dueAt })).toMatchObject({
      status: 'changed',
    });
    expect(await dueOf()).toEqual(dueAt);
    await changeOwnDue(t.db, actor, { ...mine(), dueAt: null });
    expect(await dueOf()).toBeNull();
  });

  it('needs a date later than now, and someone enrolled by hand', async () => {
    const past = { ...mine(), dueAt: hoursFrom(now, -1) };
    const future = { ...mine(), dueAt: hoursFrom(now, DAY) };
    expect(await enrolByHand(t.db, actor, past)).toEqual({ status: 'due_passed' });
    expect(await changeOwnDue(t.db, actor, future)).toEqual({ status: 'not_enrolled' });
    await seedRule(t.db, org, course, { kind: 'group', groupId: group });
    expect(await changeOwnDue(t.db, actor, future)).toEqual({ status: 'only_by_rule' });
    expect(await changeOwnDue(t.db, actor, past)).toEqual({ status: 'due_passed' });
  });
});

describe('a rule with a due date', () => {
  const save = (due?: Parameters<typeof changeRuleDue>[2]['due']) =>
    createEnrolmentRule(t.db, actor, {
      courseId: course,
      target: { kind: 'group', groupId: group },
      due,
    });

  it('is the same rule when asked for again, and differs with another due date', async () => {
    const due = { kind: 'relative', days: 14 } as const;
    expect(await save(due)).toMatchObject({ status: 'created', rule: { due } });
    expect(await save(due)).toMatchObject({ status: 'exists' });
    expect(await save()).toMatchObject({ status: 'exists', rule: { due } });
    expect(await save({ kind: 'none' })).toEqual({ status: 'differs' });
  });

  it('is refused with a date that has passed', async () => {
    const at = hoursFrom(now, -1).toISOString();
    expect(await save({ kind: 'fixed', at })).toEqual({ status: 'due_passed' });
  });

  it('leaves a record of each change', async () => {
    await save({ kind: 'relative', days: 14 });
    const [{ id: ruleId }] = await t.db
      .select()
      .from(enrolmentRules)
      .where(eq(enrolmentRules.courseId, course));
    await changeRuleDue(t.db, actor, { courseId: course, ruleId, due: { kind: 'none' } });
    await enrolByHand(t.db, actor, { ...mine(), dueAt: hoursFrom(now, DAY) });
    await changeOwnDue(t.db, actor, { ...mine(), dueAt: null });
    const events = await t.db
      .select()
      .from(schema.auditEvents)
      .where(eq(schema.auditEvents.organisationId, org))
      .orderBy(schema.auditEvents.createdAt);
    expect(events.map(({ action, details }) => [action, details])).toEqual([
      ['enrolment_rule.created', { ruleId, kind: 'group', due: 'relative' }],
      ['enrolment_rule.due_changed', { ruleId, kind: 'group', due: 'none' }],
      ['enrolment.added', { courseId: course, due: 'fixed' }],
      ['enrolment.due_changed', { courseId: course, due: 'none' }],
    ]);
  });
});
