import { and, asc, eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  finishedAt,
  hideItem,
  saveItems,
  seedInModules,
} from '../../__tests__/course-item-seeds.js';
import { ENDED, setEnd } from '../../__tests__/access-end.js';
import { deactivate, seedCourse } from '../../__tests__/course-seeds.js';
import {
  applyAll,
  enrolmentOf,
  finishCourse,
  rulesVersion,
  seedRule,
  setStatus,
  standing,
} from '../../__tests__/enrolment-rules.js';
import { seedGroup } from '../../__tests__/groups.js';
import { seedActor } from '../../__tests__/people.js';
import {
  constraintOf,
  openTestDb,
  seedOrganisation,
  seedPerson,
  type OpenTestDb,
} from '../../__tests__/test-db.js';
import { type AuditActor } from '../../audit.js';
import {
  confirmCompletion,
  deleteCourse,
  enrol,
  launchItem,
  removeEnrolment,
  restoreCourse,
} from '../../courses/index.js';
import * as schema from '../../schema.js';
import {
  createEnrolmentRule,
  deleteEnrolmentRule,
  dryRunEnrolmentRule,
  giveCoursesAfter,
  giveOwedCourses,
  type GivenOwed,
  companiesOwedCourses,
  listEnrolmentRules,
  type RuleTarget,
} from '../index.js';

const { auditEvents, enrolmentRules, enrolments, organisations } = schema;

const UNKNOWN = '0b8f6a0e-6a55-4d0e-9d55-0d0f5f8f6a01';
const NOTHING = { enrolled: 0, restored: 0, removed: 0 };

let t: OpenTestDb;
let org: string;
let basics: string;
let next: string;
let actor: AuditActor;

beforeAll(async () => {
  t = await openTestDb();
});

afterAll(async () => {
  await t.close();
});

beforeEach(async () => {
  org = await seedOrganisation(t.db);
  basics = await seedCourse(t.db, org, { title: 'Sales basics' });
  next = await seedCourse(t.db, org, { title: 'Objections' });
  actor = { id: crypto.randomUUID(), organisationId: org, requestId: 'req-after' };
});

const person = () => seedPerson(t.db, org, { status: 'active' });
const after = (afterCourseId: string): RuleTarget => ({ kind: 'course', afterCourseId });
const create = (afterCourseId = basics, courseId = next, due = {}) =>
  createEnrolmentRule(t.db, actor, { courseId, target: after(afterCourseId), ...due });
const dry = (afterCourseId = basics, courseId = next) =>
  dryRunEnrolmentRule(t.db, { organisationId: org, courseId, target: after(afterCourseId) });
const idOf = (result: Awaited<ReturnType<typeof create>>) =>
  'rule' in result ? result.rule.id : '';
const drop = (ruleId: string, courseId = next) =>
  deleteEnrolmentRule(t.db, actor, { courseId, ruleId });
const finish = (userId: string, courseId = basics, values = {}) =>
  finishCourse(t.db, { organisationId: org, userId, courseId }, values);
const finished = async (courseId = basics, values = {}) => {
  const userId = await person();
  await finish(userId, courseId, values);
  return userId;
};
const nudge = (userId: string, courseId = basics) =>
  giveCoursesAfter(t.db, { organisationId: org, userId, courseId });
const look = async (all = false): Promise<GivenOwed | 'nobody'> =>
  (await companiesOwedCourses(t.db, { all })).includes(org)
    ? giveOwedCourses(t.db, org, { all })
    : 'nobody';
const gave = (given: number) => ({ status: 'applied', given });
const sorted = (...ids: string[]) => [...ids].sort();
const daysAgo = (days: number) => new Date(Date.now() - days * 24 * 3600 * 1000);

describe('a rule for the people who finish a course', () => {
  it('gives the next course at once to those who finished before, and to nobody else', async () => {
    const [one, two] = [await finished(), await finished()];
    await enrol(t.db, { organisationId: org, userId: await person(), courseId: basics });
    await person();

    const saved = await create();

    expect(saved).toMatchObject({
      status: 'created',
      rule: {
        courseId: next,
        target: { kind: 'course', afterCourseId: basics, name: 'Sales basics' },
      },
    });
    expect(await standing(t.db, next)).toEqual(sorted(one, two));
    expect(await applyAll(t.db, org)).toEqual(NOTHING);
  });

  it('is listed with the name of the course it waits for', async () => {
    await create();
    const page = await listEnrolmentRules(t.db, { organisationId: org, courseId: next, limit: 5 });
    expect(page?.items.map(({ target }) => target)).toEqual([
      { kind: 'course', afterCourseId: basics, name: 'Sales basics' },
    ]);
  });

  it('is one rule however often it is asked for, and another for another course', async () => {
    const other = await seedCourse(t.db, org);
    expect((await create()).status).toBe('created');
    expect((await create()).status).toBe('exists');
    expect((await create(other)).status).toBe('created');
  });

  it.each<[string, () => Promise<string>]>([
    ['nobody has', () => Promise.resolve(UNKNOWN)],
    ['another organisation has', async () => seedCourse(t.db, await seedOrganisation(t.db))],
  ])('cannot wait for a course %s', async (_what, courseId) => {
    const wrong = await courseId();
    expect(await create(wrong)).toEqual({ status: 'target_not_found' });
    expect(await dry(wrong)).toEqual({ status: 'target_not_found' });
  });

  it('is recorded with who set it and both courses', async () => {
    const ruleId = idOf(await create());
    await drop(ruleId);

    const events = await t.db
      .select()
      .from(auditEvents)
      .where(eq(auditEvents.organisationId, org))
      .orderBy(asc(auditEvents.createdAt));
    const details = { ruleId, kind: 'course', afterCourseId: basics };
    expect(events).toMatchObject([
      { action: 'enrolment_rule.created', actorId: actor.id, targetId: next, details },
      { action: 'enrolment_rule.deleted', actorId: actor.id, targetId: next, details },
    ]);
  });

  it('gives a draft too, which its people see once it is published', async () => {
    const draft = await seedCourse(t.db, org, { published: false });
    const userId = await finished();
    await create(basics, draft);
    expect(await standing(t.db, draft)).toEqual([userId]);
  });
});

describe('the table', () => {
  const insert = (values: object) =>
    t.db.insert(enrolmentRules).values({
      organisationId: org,
      courseId: next,
      ...values,
    } as typeof enrolmentRules.$inferInsert);

  it.each<[string, () => object, string]>([
    [
      'a course rule without a course',
      () => ({ kind: 'course' }),
      'enrolment_rules_target_fits_kind',
    ],
    [
      'a rule for everyone that names a course',
      () => ({ kind: 'organisation', afterCourseId: basics }),
      'enrolment_rules_target_fits_kind',
    ],
    [
      'a course after itself',
      () => ({ kind: 'course', afterCourseId: next }),
      'enrolment_rules_not_after_itself',
    ],
  ])('refuses %s', async (_what, values, constraint) => {
    expect(await constraintOf(insert(values()))).toBe(constraint);
  });

  it('refuses a course of another organisation', async () => {
    const theirs = await seedCourse(t.db, await seedOrganisation(t.db));
    expect(await constraintOf(insert({ kind: 'course', afterCourseId: theirs }))).toBe(
      'enrolment_rules_after_course_organisation_fk',
    );
  });
});

describe('the count before saving', () => {
  it('is of those who finished, says who has the course, and changes nothing', async () => {
    const has = await finished();
    await enrol(t.db, { organisationId: org, userId: has, courseId: next });
    await finished();
    await deactivate(t.db, await finished());

    expect(await dry()).toEqual({ status: 'counted', people: 2, alreadyEnrolled: 1 });
    expect(await standing(t.db, next)).toEqual([has]);
    await create();
    expect(await standing(t.db, next)).toHaveLength(2);
  });

  it('leaves out someone who was taken off the first course before they finished it', async () => {
    const removedAt = new Date(Date.now() - 60_000);
    await finished(basics, { removedAt });
    const kept = await finished(basics, { completedAt: new Date(Date.now() - 120_000), removedAt });

    expect(await dry()).toEqual({ status: 'counted', people: 1, alreadyEnrolled: 0 });
    await create();
    expect(await standing(t.db, next)).toEqual([kept]);
  });
});

describe('a rule that leads back', () => {
  const titled = (title: string) => seedCourse(t.db, org, { title });

  it('is refused over any number of courses, naming them in order', async () => {
    const closing = await titled('Closing');
    await create(basics, next);
    await create(next, closing);

    const circle = {
      status: 'circle',
      courses: [
        { id: basics, title: 'Sales basics' },
        { id: next, title: 'Objections' },
        { id: closing, title: 'Closing' },
        { id: basics, title: 'Sales basics' },
      ],
    };
    expect(await create(closing, basics)).toEqual(circle);
    expect(await dry(closing, basics)).toEqual(circle);
    expect(await create(next, basics)).toMatchObject({ status: 'circle' });
  });

  it('is refused for the course itself', async () => {
    const itself = { id: basics, title: 'Sales basics' };
    const circle = { status: 'circle', courses: [itself, itself] };
    expect(await create(basics, basics)).toEqual(circle);
    expect(await dry(basics, basics)).toEqual(circle);
  });

  it('is allowed again once a rule between is gone, and two ways to one course always', async () => {
    const closing = await titled('Closing');
    const ruleId = idOf(await create(basics, next));
    await create(next, closing);
    expect((await create(basics, closing)).status).toBe('created');
    await drop(ruleId);
    expect((await create(next, basics)).status).toBe('created');
  });
});

describe('someone who finishes the first course later', () => {
  it('gets the next course then, once, and only that person', async () => {
    await create();
    const [userId, waiting] = [await finished(), await finished()];

    expect(await nudge(userId)).toEqual({ status: 'applied', given: 1 });
    expect(await standing(t.db, next)).toEqual([userId]);
    expect(await nudge(userId)).toEqual({ status: 'applied', given: 0 });
    expect(await nudge(waiting)).toEqual({ status: 'applied', given: 1 });
  });

  it('costs nothing where no rule waits for the course', async () => {
    const userId = await finished();
    const before = await rulesVersion(t.db, org);
    expect(await nudge(userId)).toEqual({ status: 'no_rule' });
    expect(await rulesVersion(t.db, org)).toBe(before);
  });

  it('goes on from course to course', async () => {
    const closing = await seedCourse(t.db, org);
    await create(basics, next);
    await create(next, closing);
    const userId = await finished();
    await nudge(userId);
    expect(await standing(t.db, closing)).toEqual([]);

    await finish(userId, next);
    await nudge(userId, next);

    expect(await standing(t.db, closing)).toEqual([userId]);
  });

  it('gets the days of the due date from then on, also with the course by hand before', async () => {
    const userId = await person();
    await enrol(t.db, { organisationId: org, userId, courseId: next });
    const ruleId = idOf(await create(basics, next, { due: { kind: 'relative', days: 14 } }));
    await finish(userId);

    await nudge(userId);

    const covered = await t.db.query.enrolmentRuleCoverage.findMany();
    expect(covered.filter((row) => row.ruleId === ruleId)).toMatchObject([
      { userId, endedAt: null },
    ]);
  });

  it('gets nothing in a closed company', async () => {
    await create();
    const userId = await finished();
    await t.db.update(organisations).set({ closedAt: new Date() }).where(eq(organisations.id, org));

    expect(await nudge(userId)).toEqual({ status: 'closed' });
    // It is found, so that whoever looks can keep it for when it opens.
    expect(await look()).toEqual({ status: 'closed' });
    expect(await standing(t.db, next)).toEqual([]);
  });
});

describe('the look for those who were missed', () => {
  it('gives the course to who finished in the last day, and finds nothing the second time', async () => {
    await create();
    const userId = await finished();
    const before = await finished(basics, { completedAt: daysAgo(3) });

    expect(await look()).toEqual(gave(1));
    expect(await standing(t.db, next)).toEqual([userId]);
    expect(await companiesOwedCourses(t.db, { all: false })).not.toContain(org);
    expect(await look(true)).toEqual(gave(1));
    expect(await standing(t.db, next)).toEqual(sorted(userId, before));
    expect(await companiesOwedCourses(t.db, { all: true })).not.toContain(org);
  });

  it('leaves a deactivated person alone, who gets the course when they are back', async () => {
    await create();
    const userId = await finished();
    await deactivate(t.db, userId);

    expect(await companiesOwedCourses(t.db, { all: true })).not.toContain(org);
    expect(await nudge(userId)).toEqual({ status: 'applied', given: 0 });

    await setStatus(t.db, userId, 'active');
    expect(await standing(t.db, next)).toEqual([userId]);
  });

  it('leaves someone alone who was taken off the first course before they finished it', async () => {
    await create();
    await finished(basics, { removedAt: daysAgo(1) });
    expect(await companiesOwedCourses(t.db, { all: true })).not.toContain(org);
  });

  it('gives back a next course that was taken away before the first was finished', async () => {
    const userId = await person();
    await enrol(t.db, { organisationId: org, userId, courseId: next });
    await removeEnrolment(t.db, { organisationId: org, userId, courseId: next });
    await create();
    await finish(userId);

    expect(await look()).toEqual(gave(1));
    expect(await standing(t.db, next)).toEqual([userId]);
  });

  it('starts a due date that was missed, and then finds nothing', async () => {
    const userId = await person();
    await enrol(t.db, { organisationId: org, userId, courseId: next });
    await create(basics, next, { due: { kind: 'relative', days: 14 } });
    await finish(userId);

    expect(await companiesOwedCourses(t.db, { all: false })).toContain(org);
    await giveOwedCourses(t.db, org, { all: false });
    expect(await companiesOwedCourses(t.db, { all: false })).not.toContain(org);
  });
});

describe('someone whose access to a course has ended', () => {
  const endOf = async (userId: string, courseId = next) => {
    const rows = await t.db.query.enrolments.findMany({
      where: and(eq(enrolments.userId, userId), eq(enrolments.courseId, courseId)),
    });
    return rows.map(({ endsAt, removedAt }) => ({ endsAt, removedAt }));
  };
  /** Someone with the next course by hand, who can no longer open it. */
  async function endedPerson() {
    const userId = await person();
    await enrol(t.db, { organisationId: org, userId, courseId: next });
    await setEnd(t.db, { userId, courseId: next }, ENDED);
    return { userId, before: await endOf(userId) };
  }

  it.each([
    ['without a due date', {}],
    ['with a due date', { due: { kind: 'relative', days: 14 } as const }],
  ])('is not given the next course again, by the answer or a look, %s', async (_what, due) => {
    await create(basics, next, due);
    const { userId, before } = await endedPerson();
    expect(before).toEqual([{ endsAt: expect.any(Date), removedAt: null }]);
    await finish(userId);

    // The answer was missed, so the first look is the one that meets this person.
    await look();
    expect(await look()).toBe('nobody');
    expect(await look(true)).toBe('nobody');
    expect(await nudge(userId)).toEqual(gave(0));

    expect(await endOf(userId)).toEqual(before);
  });

  it('is counted as having it, and stays ended when the rule is saved', async () => {
    const { userId, before } = await endedPerson();
    await finish(userId);

    expect(await dry()).toMatchObject({ people: 1, alreadyEnrolled: 1 });
    await create();

    expect(await look(true)).toBe('nobody');
    expect(await endOf(userId)).toEqual(before);
  });

  it('gets the next course, open, when it is the first one that ended after they finished', async () => {
    await create();
    const userId = await finished();
    await setEnd(t.db, { userId, courseId: basics }, ENDED);

    expect(await look()).toEqual(gave(1));
    expect(await look()).toBe('nobody');

    expect(await endOf(userId)).toEqual([{ endsAt: null, removedAt: null }]);
  });
});

describe('people an author finishes by changing the first course', () => {
  /** Someone who has finished the first of two items. */
  async function halfWay() {
    const who = await seedInModules(t.db, org, [{}, {}]);
    const { userId, courseId, items } = who;
    const launched = await launchItem(t.db, {
      organisationId: org,
      userId,
      courseId,
      itemId: items[0],
    });
    if (launched.status !== 'launched') {
      throw new Error(launched.status);
    }
    await confirmCompletion(t.db, { organisationId: org, userId, attemptId: launched.attempt.id });
    return who;
  }

  it('get the next course in the same step', async () => {
    const who = await halfWay();
    await create(who.courseId);
    expect(await standing(t.db, next)).toEqual([]);

    await saveItems(t.db, who, (tx) => hideItem(tx, who.items[1]));

    expect(await standing(t.db, next)).toEqual([who.userId]);
  });

  it('do not get it when they were taken off the first course before', async () => {
    const who = await halfWay();
    await create(who.courseId);
    await removeEnrolment(t.db, who);

    await saveItems(t.db, who, (tx) => hideItem(tx, who.items[1]));

    expect(await finishedAt(t.db, who.id)).toBeInstanceOf(Date);
    expect(await standing(t.db, next)).toEqual([]);
  });
});

describe('losing the next course', () => {
  it('is refused by hand while the rule holds it', async () => {
    const userId = await finished();
    await create();
    const target = { organisationId: org, userId, courseId: next };
    expect(await removeEnrolment(t.db, target)).toEqual({ status: 'held_by_rule' });
  });

  it('comes with the end of the rule, only for those who have it from nothing else', async () => {
    const [only, byHand] = [await finished(), await finished()];
    await enrol(t.db, { organisationId: org, userId: byHand, courseId: next });
    const ruleId = idOf(await create());

    await drop(ruleId);

    expect(await standing(t.db, next)).toEqual([byHand]);
    expect(await enrolmentOf(t.db, only, next)).toMatchObject({ removedAt: expect.any(Date) });
  });

  it('does not come with losing the first course after finishing it', async () => {
    const userId = await finished();
    await create();
    await removeEnrolment(t.db, { organisationId: org, userId, courseId: basics });
    expect(await enrolmentOf(t.db, userId, basics)).toMatchObject({ removedAt: expect.any(Date) });

    await applyAll(t.db, org);

    expect(await standing(t.db, next)).toEqual([userId]);
  });
});

describe('taking away a course that was finished long ago', () => {
  /** Whether it was recorded as lost now, and not on the day it was finished. */
  const isLostNow = async (userId: string, courseId: string) => {
    const removedAt = (await enrolmentOf(t.db, userId, courseId))?.removedAt;
    return removedAt instanceof Date && removedAt > daysAgo(1);
  };

  it('is recorded as of now when it is removed by hand', async () => {
    const userId = await finished(basics, { completedAt: daysAgo(100) });
    await removeEnrolment(t.db, { organisationId: org, userId, courseId: basics });

    expect(await isLostNow(userId, basics)).toBe(true);
  });

  it('is recorded as of now when the rule that gave it ends', async () => {
    const userId = await finished();
    const ruleId = idOf(await create());
    await finish(userId, next, { completedAt: daysAgo(100) });

    await drop(ruleId);

    expect(await isLostNow(userId, next)).toBe(true);
  });
});

describe('the first course', () => {
  // A deleted course names who deleted it.
  beforeEach(async () => {
    actor = await seedActor(t.db, org, 'admin');
  });

  it('can be deleted while nobody has it, and its rules go with a record', async () => {
    const ruleId = idOf(await create());

    expect(await deleteCourse(t.db, actor, basics)).toBe('deleted');

    const [gone] = await t.db
      .select()
      .from(auditEvents)
      .where(and(eq(auditEvents.targetId, next), eq(auditEvents.action, 'enrolment_rule.deleted')));
    expect(gone.details).toEqual({ ruleId, kind: 'course', afterCourseId: basics });
    expect(
      await t.db.select().from(enrolmentRules).where(eq(enrolmentRules.courseId, next)),
    ).toEqual([]);
  });

  it('comes back without the rules that waited for it, and says how many there were', async () => {
    const other = await seedCourse(t.db, org);
    await create();
    await create(basics, other);
    const staying = idOf(await create(next, other));
    await seedRule(t.db, org, basics, { kind: 'group', groupId: await seedGroup(t.db, org) });

    await deleteCourse(t.db, actor, basics);
    expect(await restoreCourse(t.db, actor, basics)).toMatchObject({
      status: 'restored',
      lost: { enrolmentRules: 3, learningPaths: 0 },
    });

    const left = await t.db
      .select()
      .from(enrolmentRules)
      .where(eq(enrolmentRules.organisationId, org));
    expect(left.map(({ id }) => id)).toEqual([staying]);
    const userId = await finished();
    expect(await nudge(userId)).toEqual({ status: 'no_rule' });
    expect(await look(true)).toBe('nobody');
    expect(await standing(t.db, next)).toEqual([]);
  });

  it('is not waited for by a new rule once it is deleted', async () => {
    await deleteCourse(t.db, actor, basics);
    expect(await create()).toEqual({ status: 'target_not_found' });
    expect(await dry()).toEqual({ status: 'target_not_found' });
  });

  it('keeps its rules when it cannot be deleted', async () => {
    await finished();
    await create();
    expect(await deleteCourse(t.db, actor, basics)).toBe('has_enrolments');
    expect(await t.db.$count(enrolmentRules, eq(enrolmentRules.courseId, next))).toBe(1);
    expect(
      await t.db.$count(enrolments, sql`${eq(enrolments.courseId, next)} and removed_at is null`),
    ).toBe(1);
  });
});
