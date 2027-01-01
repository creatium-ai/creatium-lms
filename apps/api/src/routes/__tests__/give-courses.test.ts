import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  ErrorBody,
  GIVE_COURSES_CHANGED_SINCE,
  GIVE_COURSES_LIMITS,
  GiveCoursesCheckResponse,
  GiveCoursesResponse,
} from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import { deactivate, seedCourse, seedPerson } from '@open-lms/db/testing';
import { openWorld, type Actor, type World } from '../../__tests__/world.js';

const { auditEvents, courses, enrolments, enrolmentRules, mailQueue } = schema;
const CHECK = '/enrolments/several/check';
const SAVE = '/enrolments/several';
const DUE = '2999-01-14T23:59:59.000Z';
const [EARLIER, NONE] = [new Date('2998-01-01T00:00:00.000Z'), '0'.repeat(64)];

let w: World;
let admin: Actor;
let org: string;
let ana: string;
let ben: string;
let fire: string;
let water: string;

beforeAll(async () => {
  w = await openWorld();
});
beforeEach(async () => {
  const [row] = await w.db.insert(schema.organisations).values({ name: 'Oak' }).returning();
  org = row.id;
  admin = await w.actor(['admin'], org);
  ana = await seedPerson(w.db, org, { status: 'active' });
  ben = await seedPerson(w.db, org, { status: 'invited' });
  fire = await seedCourse(w.db, org, { title: 'Fire', published: true });
  water = await seedCourse(w.db, org, { title: 'Water', published: true });
});
afterAll(() => w.close());

const all = () => ({ userIds: [ana, ben], courseIds: [fire, water] });
type Choice = ReturnType<typeof all> & { due?: unknown };
const check = async (choice: Choice = all()) => {
  const res = await admin.call('post', CHECK, choice);
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  return GiveCoursesCheckResponse.parse(res.body);
};
const save = (choice: Choice, seen = NONE, caller = admin) =>
  caller.call('post', SAVE, { ...choice, seen });
const give = async (choice: Choice = all()) => {
  const res = await save(choice, (await check(choice)).seen);
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  return GiveCoursesResponse.parse(res.body);
};
const expectChanged = (res: { status: number; body: unknown }) => {
  expect(res.status).toBe(409);
  const [detail] = ErrorBody.parse(res.body).error.details ?? [];
  expect(detail.path).toBe(GIVE_COURSES_CHANGED_SINCE);
};
const held = () => w.db.select().from(enrolments).where(eq(enrolments.organisationId, org));
const heldBy = async (userId: string, courseId: string) =>
  (await held()).find((row) => row.userId === userId && row.courseId === courseId);
const records = async (action: string) =>
  w.db
    .select()
    .from(auditEvents)
    .where(and(eq(auditEvents.organisationId, org), eq(auditEvents.action, action)));
const hold = (userId: string, courseId: string, more: object = {}) =>
  w.db.insert(enrolments).values({ organisationId: org, userId, courseId, ...more });

describe('several courses for several people', () => {
  it('counts what is new and what is there, and saves nothing yet', async () => {
    await hold(ana, fire);
    expect(await check()).toMatchObject({
      ...{ people: 2, courses: 2, new: 3, existing: 1, returns: 0 },
      ...{ peopleLeftOut: [], coursesLeftOut: [], courseEmails: false },
    });
    expect(await held()).toHaveLength(1);
  });

  it('names who has it already for one course, and for no more', async () => {
    await hold(ana, fire);
    await hold(ben, fire, { removedAt: new Date() });
    expect(await check({ ...all(), courseIds: [fire] })).toMatchObject({
      ...{ haveIt: [ana], isDraft: false },
    });
    expect((await check()).haveIt).toEqual([]);
  });

  it('gives each person each course, by hand and with the one due date', async () => {
    expect(await give({ ...all(), due: { kind: 'fixed', at: DUE } })).toEqual({
      ...{ given: 4, existing: 0 },
    });
    const rows = await held();
    expect(rows).toHaveLength(4);
    for (const row of rows) {
      expect(row).toMatchObject({ byHand: true, removedAt: null, dueAt: new Date(DUE) });
    }
  });

  it('leaves a course somebody has as it is, with its date and what they did', async () => {
    const completedAt = new Date('2026-01-01T00:00:00.000Z');
    await hold(ana, fire, { dueAt: EARLIER, completedAt });
    const before = await heldBy(ana, fire);
    await give({ ...all(), due: { kind: 'fixed', at: DUE } });
    expect(await heldBy(ana, fire)).toEqual(before);
  });

  it('leaves a course that a rule gives as it is too', async () => {
    await w.db
      .insert(enrolmentRules)
      .values({ organisationId: org, courseId: fire, kind: 'organisation' });
    const before = await heldBy(ana, fire);
    expect(before).toMatchObject({ byHand: false, removedAt: null });
    expect(await give()).toEqual({ given: 2, existing: 2 });
    expect(await heldBy(ana, fire)).toEqual(before);
  });

  it('gives back a course that was taken away, without its old dates, and says so', async () => {
    await hold(ana, fire, { dueAt: EARLIER, endsAt: EARLIER, removedAt: new Date() });
    expect(await check()).toMatchObject({ new: 4, returns: 1 });
    await give();
    expect(await heldBy(ana, fire)).toMatchObject({ removedAt: null, dueAt: null, endsAt: null });
  });

  it('writes one record of it all, and the usual one of each enrollment', async () => {
    await hold(ana, fire);
    await give();
    expect(await records('enrolment.several_added')).toMatchObject([
      {
        ...{ targetType: 'organisation', targetId: org, actorId: admin.id },
        details: { people: '2', courses: '2', enrolments: '3' },
      },
    ]);
    const added = await records('enrolment.added');
    expect(added).toHaveLength(3);
    expect(added.map(({ targetId }) => targetId).sort()).toEqual([ana, ben, ben].sort());
  });

  it('puts all the new courses of a person in one email', async () => {
    await w.db.insert(schema.courseEmailSettings).values({ organisationId: org });
    await give();
    const waiting = await w.db.select().from(mailQueue).where(eq(mailQueue.organisationId, org));
    const [mine] = [waiting.filter(({ userId }) => userId === ana)];
    // One line for each course; the sender puts the lines of one person with one time together.
    expect(mine).toHaveLength(2);
    expect(new Set(mine.map(({ sendAt }) => sendAt.getTime())).size).toBe(1);
  });
});

describe('who and what cannot be used', () => {
  it('is left out and named: a deactivated person, a draft, and what is not here', async () => {
    await deactivate(w.db, ben);
    const draft = await seedCourse(w.db, org, { title: 'Draft', published: false });
    const other = await w.actor(
      ['admin'],
      (await w.db.insert(schema.organisations).values({ name: 'Elm' }).returning())[0].id,
    );
    const theirs = await seedCourse(w.db, other.organisationId, { title: 'Fire', published: true });
    const choice = { userIds: [ana, ben, other.id], courseIds: [fire, draft, theirs] };
    expect(await check(choice)).toMatchObject({
      ...{ people: 1, courses: 1, new: 1 },
      ...{ peopleLeftOut: [ben, other.id], coursesLeftOut: [draft, theirs] },
    });
    expect(await give(choice)).toEqual({ given: 1, existing: 0 });
    expect(await w.db.$count(enrolments, eq(enrolments.userId, other.id))).toBe(0);
  });

  it('gives a draft by itself, as one person can be given one', async () => {
    const draft = await seedCourse(w.db, org, { title: 'Draft', published: false });
    const choice = { userIds: [ana, ben], courseIds: [draft] };
    expect(await check(choice)).toMatchObject({ isDraft: true, new: 2, coursesLeftOut: [] });
    expect(await give(choice)).toEqual({ given: 2, existing: 0 });
    expect(await heldBy(ana, draft)).toMatchObject({ byHand: true, removedAt: null });
  });

  it('leaves out a deleted course', async () => {
    await w.db
      .update(courses)
      .set({ published: false, deletedAt: new Date() })
      .where(eq(courses.id, water));
    expect((await check()).coursesLeftOut).toEqual([water]);
  });

  it.each([
    ['nobody', () => ({ userIds: [] })],
    ['no course', () => ({ courseIds: [] })],
    ['somebody twice', () => ({ userIds: [ana, ana.toUpperCase()] })],
    ['too many people', () => ({ userIds: ids(GIVE_COURSES_LIMITS.people + 1) })],
    ['too many courses', () => ({ courseIds: ids(GIVE_COURSES_LIMITS.courses + 1) })],
    ['a date that passed', () => ({ due: { kind: 'fixed', at: '2020-01-01T00:00:00Z' } })],
  ])('refuses %s', async (_what, change) => {
    const choice = { ...all(), ...change() };
    expect((await admin.call('post', CHECK, choice)).status).toBe(400);
    expect((await save(choice)).status).toBe(400);
  });
});

const ids = (count: number): string[] => Array.from({ length: count }, () => crypto.randomUUID());

describe('a choice that changed since it was counted', () => {
  const changes: [string, () => Promise<unknown>][] = [
    ['a person was deactivated', () => deactivate(w.db, ben)],
    [
      'a course was unpublished',
      () => w.db.update(courses).set({ published: false }).where(eq(courses.id, water)),
    ],
    ['somebody got one of the courses', () => hold(ana, fire)],
    [
      'the emails were turned on',
      () => w.db.insert(schema.courseEmailSettings).values({ organisationId: org }),
    ],
  ];
  it.each(changes)('saves nothing when %s', async (_what, change) => {
    const { seen } = await check();
    await change();
    const before = await held();
    expectChanged(await save(all(), seen));
    expect(await held()).toEqual(before);
    expect(await records('enrolment.several_added')).toEqual([]);
  });

  it('is not saved with the key of another choice or another date', async () => {
    const { seen } = await check();
    expectChanged(await save({ ...all(), userIds: [ana] }, seen));
    expectChanged(await save({ ...all(), due: { kind: 'fixed', at: DUE } }, seen));
    expect(await held()).toEqual([]);
  });

  it('has nothing left to save the second time', async () => {
    const { seen } = await check();
    expect((await save(all(), seen)).status).toBe(200);
    expectChanged(await save(all(), seen));
    const again = await check();
    expect(again).toMatchObject({ new: 0, existing: 4 });
    expect(again.seen).toBeUndefined();
  });
});

it.each(['manager', 'author', 'auditor'] as const)('is not for a %s', async (role) => {
  const caller = await w.actor([role], org);
  const { seen } = await check();
  expect((await caller.call('post', CHECK, all())).status).toBe(403);
  expect((await save(all(), seen, caller)).status).toBe(403);
  expect(await held()).toEqual([]);
});
