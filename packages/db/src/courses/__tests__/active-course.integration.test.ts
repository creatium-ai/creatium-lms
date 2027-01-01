import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hideItem, saveItems, seedInModules } from '../../__tests__/course-item-seeds.js';
import { seedCourse, seedEnrolment, type SeededEnrolment } from '../../__tests__/course-seeds.js';
import { expiresIn, giveCertificates, renew } from '../../__tests__/renewal-seeds.js';
import { seedItem } from '../../__tests__/module-seeds.js';
import {
  openTestDb,
  seedOrganisation,
  SQLSTATE,
  sqlStateOf,
  type OpenTestDb,
} from '../../__tests__/test-db.js';
import * as schema from '../../schema.js';
import { findActiveCourse, pickActiveCourse } from '../active-course.js';
import { removeEnrolment } from '../enrolments.js';

const { activeCourses, courses, enrolments } = schema;

let t: OpenTestDb;
let org: string;
let other: string;

beforeAll(async () => {
  t = await openTestDb();
  org = await seedOrganisation(t.db);
  other = await seedOrganisation(t.db);
});

afterAll(async () => {
  await t.close();
});

const pick = (e: Omit<SeededEnrolment, 'id'>) => pickActiveCourse(t.db, e);
const active = (e: Pick<SeededEnrolment, 'organisationId' | 'userId'>) => findActiveCourse(t.db, e);
const rowsOf = (userId: string) =>
  t.db.select().from(activeCourses).where(eq(activeCourses.userId, userId));
const MARK = { completedReason: 'In person', completedDay: '2026-12-01' };
const finish = (id: string, mark = {}) =>
  t.db
    .update(enrolments)
    .set({ completedAt: new Date(), ...mark })
    .where(eq(enrolments.id, id));

async function picked(course = {}): Promise<SeededEnrolment> {
  const e = await seedEnrolment(t.db, org, course);
  expect(await pick(e)).toBe(true);
  expect(await active(e)).toBe(e.courseId);
  return e;
}

/** Another course the same person is enrolled in. */
async function alsoIn(e: SeededEnrolment, course = {}): Promise<SeededEnrolment> {
  const courseId = await seedCourse(t.db, org, course);
  const [{ id }] = await t.db
    .insert(enrolments)
    .values({ organisationId: org, userId: e.userId, courseId })
    .returning();
  return { ...e, id, courseId };
}

describe('picking the active course', () => {
  it('is nothing before the first pick', async () => {
    expect(await active(await seedEnrolment(t.db, org))).toBeNull();
  });

  it('keeps the last one picked, in one row', async () => {
    const first = await picked();
    const second = await alsoIn(first);
    expect(await pick(second)).toBe(true);
    expect(await active(first)).toBe(second.courseId);
    expect(await rowsOf(first.userId)).toHaveLength(1);
  });

  it('takes two picks at once: one of them wins and none fails', async () => {
    const first = await seedEnrolment(t.db, org);
    const second = await alsoIn(first);
    expect(await Promise.all([pick(first), pick(second)])).toEqual([true, true]);
    expect([first.courseId, second.courseId]).toContain(await active(first));
  });

  it.each([
    ['only someone else is in', () => seedEnrolment(t.db, org)],
    ['that is not published', () => seedEnrolment(t.db, org, { published: false })],
  ])('refuses a course %s, and keeps the one before', async (_what, make) => {
    const mine = await picked();
    const made = await make();
    const asked = { ...mine, courseId: made.courseId };
    expect(await pick(asked)).toBe(false);
    expect(await active(mine)).toBe(mine.courseId);
  });

  it('refuses a course of another organisation, also for a person enrolled there', async () => {
    const theirs = await seedEnrolment(t.db, other);
    const mine = await picked();
    expect(await pick({ ...mine, courseId: theirs.courseId })).toBe(false);
    expect(await pick({ ...theirs, organisationId: org })).toBe(false);
    expect(await rowsOf(theirs.userId)).toEqual([]);
  });

  it('refuses a course the person was taken out of', async () => {
    const e = await seedEnrolment(t.db, org);
    await removeEnrolment(t.db, e);
    expect(await pick(e)).toBe(false);
  });
});

describe('a pick that no longer counts is as none', () => {
  it('when the course is finished', async () => {
    const e = await picked();
    await finish(e.id);
    expect(await active(e)).toBeNull();
  });

  it('but a finished course counts again once a lesson is added to it', async () => {
    const e = await seedInModules(t.db, org, [{}]);
    await pick(e);
    await finish(e.id);
    await hideItem(t.db, e.items[0]!);
    expect(await active(e)).toBeNull();
    await saveItems(t.db, e, (tx) => seedItem(tx, e.module, 1));
    expect(await active(e)).toBe(e.courseId);
  });

  it.each([
    ['without lessons', () => seedEnrolment(t.db, org), {}],
    ['of lessons that was only marked as completed', () => seedInModules(t.db, org, [{}]), MARK],
  ])('but a course %s counts again while its certificate is renewed', async (_what, make, mark) => {
    const e = await make();
    await pick(e);
    await giveCertificates(t.db, e);
    await finish(e.id, mark);
    await expiresIn(t.db, e, 5);
    expect(await active(e)).toBeNull();
    expect(await renew(t.db, e)).toMatchObject({ status: 'started' });
    expect(await active(e)).toBe(e.courseId);
  });

  it('when the course is taken offline', async () => {
    const e = await picked();
    await t.db.update(courses).set({ published: false }).where(eq(courses.id, e.courseId));
    expect(await active(e)).toBeNull();
  });

  it('when the person is taken out of it', async () => {
    const e = await picked();
    await removeEnrolment(t.db, e);
    expect(await active(e)).toBeNull();
  });

  it('when it is read for another organisation', async () => {
    const e = await picked();
    expect(await active({ ...e, organisationId: other })).toBeNull();
  });

  it('when the course is deleted: the choice goes with it and does not hold it back', async () => {
    const e = await picked();
    await t.db.delete(enrolments).where(eq(enrolments.id, e.id));
    await t.db.delete(courses).where(eq(courses.id, e.courseId));
    expect(await active(e)).toBeNull();
    expect(await rowsOf(e.userId)).toEqual([]);
  });
});

it('the database itself refuses a course of another organisation', async () => {
  const { userId } = await seedEnrolment(t.db, org);
  const theirs = await seedCourse(t.db, other);
  const row = { userId, organisationId: org, courseId: theirs };
  expect(await sqlStateOf(t.db.insert(activeCourses).values(row))).toBe(SQLSTATE.foreignKey);
});
