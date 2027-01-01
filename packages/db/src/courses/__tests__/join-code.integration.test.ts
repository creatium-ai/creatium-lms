import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { seedCourse } from '../../__tests__/course-seeds.js';
import {
  openTestDb,
  seedOrganisation,
  seedPerson,
  type OpenTestDb,
} from '../../__tests__/test-db.js';
import { auditEvents, courseCatalogSettings, courses, enrolments } from '../../schema.js';
import { hasCatalog, isOffered, joinByCode, joinListedCourse, myCatalog } from '../catalog-join.js';
import { readCatalogSetting, renewJoinCode, saveCatalogSetting } from '../catalog-settings.js';
import type { CatalogLearner } from '../catalog.js';
import { copyCourse } from '../copy/index.js';
import { JOIN_CODE_LENGTH, JOIN_CODE_LETTERS, newJoinCode } from '../join-code.js';

const LISTED = { until: null, listed: true };
const HIDDEN = { until: null, listed: false };
const LAST_DAY = '2999-01-14T23:59:59.000Z';
const moved = 'changed_meanwhile';

let t: OpenTestDb;
let org: string;
let course: string;
let admin: string;
let person: CatalogLearner;

const actor = (organisationId = org) => ({ organisationId, id: admin, requestId: 'r1' });
const read = (courseId = course) => readCatalogSetting(t.db, { courseId, organisationId: org });
const save = (edit: Partial<Parameters<typeof saveCatalogSetting>[2]>, who = actor()) =>
  saveCatalogSetting(t.db, who, { courseId: course, enabled: false, was: false, ...edit });
const codeOf = async (courseId = course) => (await read(courseId))?.code?.text ?? '';
const listed = (who = person, codes = true) => myCatalog(t.db, who, { limit: 10, codes });
const NONE = { items: [], next: null };
const join = (code: string, who = person, courseId?: string) =>
  joinByCode(t.db, who, { code, courseId });
const expire = () =>
  t.db
    .update(courseCatalogSettings)
    .set({ joinCodeUntil: new Date(Date.now() - 1000) })
    .where(eq(courseCatalogSettings.courseId, course));
const audited = async () =>
  (
    await t.db
      .select()
      .from(auditEvents)
      .where(eq(auditEvents.targetId, course))
      .orderBy(auditEvents.createdAt)
  ).map(({ details }) => details);

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(async () => {
  await t.close();
});
beforeEach(async () => {
  org = await seedOrganisation(t.db);
  admin = await seedPerson(t.db, org, { status: 'active' });
  const id = await seedPerson(t.db, org, { status: 'active' });
  person = { organisationId: org, id, requestId: 'r1' };
  course = await seedCourse(t.db, org, { title: 'Customer conversations' });
});

describe('the code of a course', () => {
  it('is made with the setting, kept through other changes and gone when it is off', async () => {
    await save({ code: LISTED });
    const code = await codeOf();
    expect(code).toHaveLength(JOIN_CODE_LENGTH);
    expect([...code].filter((letter) => !JOIN_CODE_LETTERS.includes(letter))).toEqual([]);
    const next = { until: LAST_DAY, listed: false };
    expect(await save({ code: next, codeWas: LISTED })).toEqual({
      enabled: false,
      code: { ...next, text: code },
    });
    await save({ enabled: true, codeWas: next });
    expect(await read()).toEqual({ enabled: true });
    await save({ enabled: false, was: true, code: LISTED });
    expect(await codeOf()).not.toBe(code);
  });

  it('is told apart in the audit log, and never written there', async () => {
    await save({ code: LISTED });
    await save({ code: HIDDEN, codeWas: LISTED });
    const first = await codeOf();
    await renewJoinCode(t.db, actor(), { courseId: course, was: first });
    expect(await audited()).toEqual([
      { changed: ['catalog', 'joinCode'] },
      { changed: ['catalog'] },
      { changed: ['joinCode'] },
    ]);
    const all = JSON.stringify(await t.db.select().from(auditEvents));
    expect(all).not.toContain(first);
    expect(all).not.toContain(await codeOf());
  });

  it('refuses a change made from older values, and the same change twice is one', async () => {
    await save({ code: LISTED });
    const code = await codeOf();
    expect(await save({ code: LISTED })).toMatchObject({ code: { text: code } });
    expect(await audited()).toHaveLength(1);
    expect(await save({ enabled: true })).toBe(moved);
    expect(await save({ code: HIDDEN, codeWas: { until: LAST_DAY, listed: true } })).toBe(moved);
    expect(await codeOf()).toBe(code);
  });

  it('refuses a last day that is over, except one that was there', async () => {
    const until = '2020-01-01T23:59:59.000Z';
    expect(await save({ code: { until, listed: true } })).toBe('past');
    await save({ code: LISTED });
    await expire();
    const was = (await read())?.code;
    const codeWas = { until: was?.until ?? null, listed: true };
    expect(await save({ code: { ...codeWas, listed: false }, codeWas })).toMatchObject({
      code: { listed: false, text: was?.text },
    });
  });

  it('is for the company of the course only', async () => {
    const other = await seedOrganisation(t.db);
    await save({ code: LISTED });
    expect(await readCatalogSetting(t.db, { courseId: course, organisationId: other })).toBeNull();
    const was = await codeOf();
    expect(await renewJoinCode(t.db, actor(other), { courseId: course, was })).toBeNull();
    expect(await save({ enabled: true }, actor(other))).toBeNull();
  });

  it('is not copied with the course', async () => {
    await save({ code: LISTED });
    const copied = await copyCourse(t.db, actor(), course);
    expect(JSON.stringify(copied)).not.toContain(await codeOf());
    const rows = await t.db
      .select()
      .from(courseCatalogSettings)
      .where(eq(courseCatalogSettings.organisationId, org));
    expect(rows).toHaveLength(1);
    expect(await t.db.select().from(courses).where(eq(courses.organisationId, org))).toHaveLength(
      2,
    );
  });

  it('has no order that gives the next one away', () => {
    expect(new Set(Array.from({ length: 200 }, newJoinCode)).size).toBe(200);
  });
});

describe('another code', () => {
  it('stops the old one at once, and keeps who joined', async () => {
    await save({ code: LISTED });
    const old = await codeOf();
    await join(old);
    const made = await renewJoinCode(t.db, actor(), { courseId: course, was: old });
    const now = await codeOf();
    expect(made).toEqual({ enabled: false, code: { ...LISTED, text: now } });
    const late = { ...person, id: await seedPerson(t.db, org, { status: 'active' }) };
    expect(await join(old, late)).toBeNull();
    expect(await join(now, late)).toEqual({ status: 'joined', courseId: course });
    expect(
      await t.db.select().from(enrolments).where(eq(enrolments.courseId, course)),
    ).toHaveLength(2);
    // Someone with the page from before does not replace a code they have not seen.
    expect(await renewJoinCode(t.db, actor(), { courseId: course, was: old })).toBe(moved);
  });

  it('has no last day when that was over', async () => {
    await save({ code: LISTED });
    await expire();
    expect(await join(await codeOf())).toBeNull();
    await renewJoinCode(t.db, actor(), { courseId: course, was: await codeOf() });
    expect(await join(await codeOf())).toMatchObject({ status: 'joined' });
  });
});

describe('joining with a code', () => {
  it('works once, also for a course that is not listed', async () => {
    await save({ code: HIDDEN });
    const code = await codeOf();
    expect(await listed()).toEqual({ ...NONE, hasCodes: true });
    expect(await hasCatalog(t.db, person)).toBe(true);
    expect(await isOffered(t.db, person, course)).toBe(false);
    expect(await join(code)).toEqual({ status: 'joined', courseId: course });
    expect(await join(code)).toEqual({ status: 'already_enrolled', courseId: course });
  });

  it('is asked for on a listed course, which nobody joins without it', async () => {
    await save({ code: LISTED });
    expect(await listed()).toMatchObject({
      hasCodes: true,
      items: [{ id: course, needsCode: true }],
    });
    // A web app from before codes does not ask for them, and hears nothing it can't read.
    expect(await listed(person, false)).toEqual(NONE);
    expect(await isOffered(t.db, person, course)).toBe(true);
    expect(await joinListedCourse(t.db, person, course)).toBe('unavailable');
    const other = await seedCourse(t.db, org);
    expect(await join(await codeOf(), person, other)).toBeNull();
    expect(await join(await codeOf(), person, course)).toMatchObject({ status: 'joined' });
  });

  it('is over after the last day: the course is no longer listed either', async () => {
    await save({ code: LISTED });
    await expire();
    expect(await join(await codeOf())).toBeNull();
    expect(await listed()).toEqual(NONE);
    expect(await hasCatalog(t.db, person)).toBe(false);
  });

  it.each<[string, () => Promise<unknown>]>([
    ['a draft', () => t.db.update(courses).set({ published: false }).where(eq(courses.id, course))],
    [
      'a deleted course',
      () =>
        t.db
          .update(courses)
          .set({ published: false, deletedAt: new Date() })
          .where(eq(courses.id, course)),
    ],
    [
      'who was taken out',
      () =>
        t.db.insert(enrolments).values({
          organisationId: org,
          courseId: course,
          userId: person.id,
          removedAt: new Date(),
        }),
    ],
    ['a course that is open to anyone now', () => save({ enabled: true, codeWas: LISTED })],
  ])('answers the same as for no such code: %s', async (_, change) => {
    await save({ code: LISTED });
    const code = await codeOf();
    await change();
    expect(await join(code)).toBeNull();
    expect(await join('ABCD2345')).toBeNull();
  });

  it('opens nothing in another company, also when both have the same code', async () => {
    await save({ code: LISTED });
    const code = await codeOf();
    const other = await seedOrganisation(t.db);
    const id = await seedPerson(t.db, other, { status: 'active' });
    const stranger = { organisationId: other, id, requestId: null };
    expect(await join(code, stranger)).toBeNull();
    expect(await listed(stranger)).toEqual(NONE);
    const theirs = await seedCourse(t.db, other);
    const row = { courseId: theirs, organisationId: other, joinCode: code };
    await t.db.insert(courseCatalogSettings).values(row);
    expect(await join(code, stranger)).toMatchObject({ courseId: theirs });
    // In one company a code is of one course.
    const second = { courseId: await seedCourse(t.db, other), organisationId: other };
    await expect(
      t.db.insert(courseCatalogSettings).values({ ...second, joinCode: code }),
    ).rejects.toThrow();
  });
});
