import { and, desc, eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { seedCourse, unnamed } from '../../__tests__/course-seeds.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../__tests__/test-db.js';
import * as schema from '../../schema.js';
import { listCourseCategories } from '../categories.js';
import { deleteCourse } from '../delete.js';
import { restoreCourse } from '../restore.js';
import { type RenameCategory, renameCourseCategory } from '../rename-category.js';

const { auditEvents, courses } = schema;
const LONG_AGO = new Date('2026-01-01T00:00:00Z');

let t: OpenTestDb;
let org: string;
let other: string;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());
beforeEach(async () => {
  org = await seedOrganisation(t.db);
  other = await seedOrganisation(t.db);
});

const add = (category: string | null, more: Parameters<typeof seedCourse>[2] = {}) =>
  seedCourse(t.db, org, { category, updatedAt: LONG_AGO, ...more });
const rename = (asked: RenameCategory) =>
  renameCourseCategory(t.db, { organisationId: org, id: null, requestId: 'req-1' }, asked);
const categoryOf = async (id: string) =>
  (await t.db.select().from(courses).where(eq(courses.id, id)))[0].category;
const namesOf = async (of = org) =>
  (await listCourseCategories(t.db, of, 1)).map(({ category, count }) => [category, count]);
const records = () =>
  t.db
    .select({ action: auditEvents.action, details: auditEvents.details, on: auditEvents.targetId })
    .from(auditEvents)
    .where(
      and(eq(auditEvents.organisationId, org), eq(auditEvents.action, 'course.category_renamed')),
    )
    .orderBy(desc(auditEvents.createdAt));

describe('renaming a category', () => {
  it('changes each of its courses, drafts and those that open one thing too', async () => {
    const empty = { kind: null, contentUrl: null, completionRule: null } as const;
    const ids = [
      await add('Sales'),
      await add('sales', { published: false }),
      await add('Sales', { ...empty, published: false, hasModules: true }),
    ];
    await add('Safety');
    await add(null);
    expect(await rename({ from: 'SALES', to: 'Field sales' })).toEqual({
      status: 'renamed',
      category: 'Field sales',
      courses: 3,
      merged: false,
    });
    for (const id of ids) {
      expect(await categoryOf(id)).toBe('Field sales');
    }
    expect(await namesOf()).toEqual([
      ['Field sales', 3],
      ['Safety', 1],
      [null, 1],
    ]);
  });

  it('leaves the courses of another company alone', async () => {
    await add('Sales');
    await seedCourse(t.db, other, { category: 'Sales' });
    await rename({ from: 'Sales', to: 'Field sales' });
    expect(await namesOf(other)).toEqual([['Sales', 1]]);
  });

  it('is no matter of what another company uses', async () => {
    await add('Sales');
    await seedCourse(t.db, other, { category: 'Marketing' });
    expect(await rename({ from: 'Sales', to: 'Marketing' })).toMatchObject({ merged: false });
  });

  it('changes nothing else of a course but the day it was changed', async () => {
    const id = await add('Sales', { description: 'As it was', objectives: ['Ask first'] });
    const [before] = await t.db.select().from(courses).where(eq(courses.id, id));
    await rename({ from: 'Sales', to: 'Field sales' });
    const [after] = await t.db.select().from(courses).where(eq(courses.id, id));
    expect(after.updatedAt.getTime()).toBeGreaterThan(LONG_AGO.getTime());
    expect(after).toEqual({
      ...before,
      category: 'Field sales',
      updatedAt: after.updatedAt,
    });
  });

  it('puts right how it is written without a question, for the courses written otherwise', async () => {
    await add('sales');
    await add('sales');
    const right = await add('Sales');
    expect(await rename({ from: 'sales', to: 'Sales' })).toMatchObject({
      status: 'renamed',
      category: 'Sales',
      courses: 2,
      merged: false,
    });
    const [kept] = await t.db.select().from(courses).where(eq(courses.id, right));
    expect(kept.updatedAt).toEqual(LONG_AGO);
  });

  it('keeps no record when it was so already', async () => {
    await add('Sales');
    expect(await rename({ from: 'Sales', to: 'Sales' })).toMatchObject({ courses: 0 });
    expect(await records()).toEqual([]);
  });

  it('says when no course is in it any more', async () => {
    await add('Marketing');
    expect(await rename({ from: 'Sales', to: 'Marketing' })).toEqual({ status: 'not_found' });
    expect(await rename({ from: 'Sales', to: 'Field sales' })).toEqual({ status: 'not_found' });
  });
});

describe('a new name that is in use', () => {
  it('changes nothing until it is said that the two become one', async () => {
    await add('Sales');
    await add('Marketing');
    expect(await rename({ from: 'Sales', to: 'marketing' })).toEqual({ status: 'in_use' });
    expect(await namesOf()).toEqual([
      ['Marketing', 1],
      ['Sales', 1],
    ]);
    expect(await records()).toEqual([]);
  });

  it('makes one category of the two, as the one in use is written', async () => {
    await add('Sales');
    await add('Sales');
    await add('Marketing');
    expect(await rename({ from: 'Sales', to: 'MARKETING', merge: true })).toEqual({
      status: 'renamed',
      category: 'Marketing',
      courses: 2,
      merged: true,
    });
    expect(await namesOf()).toEqual([['Marketing', 3]]);
  });

  it('is a plain rename when nobody uses the name after all', async () => {
    await add('Sales');
    expect(await rename({ from: 'Sales', to: 'Marketing', merge: true })).toMatchObject({
      category: 'Marketing',
      merged: false,
    });
  });
});

describe('a deleted course', () => {
  async function deleted(category: string): Promise<string> {
    const id = await add(category, { published: false });
    await deleteCourse(t.db, unnamed(org), id);
    return id;
  }

  it('gets the new name without being counted, and has it when it comes back', async () => {
    await add('Sales');
    const id = await deleted('Sales');
    expect(await rename({ from: 'Sales', to: 'Field sales' })).toMatchObject({ courses: 1 });
    expect(await records()).toMatchObject([{ details: { courses: '1' } }]);
    await restoreCourse(t.db, unnamed(org), id);
    expect(await namesOf()).toEqual([['Field sales', 2]]);
  });

  it('is no category of its own: there is none to rename, and no name is in use', async () => {
    await deleted('Marketing');
    expect(await rename({ from: 'Marketing', to: 'Events' })).toEqual({ status: 'not_found' });
    await add('Sales');
    expect(await rename({ from: 'Sales', to: 'marketing' })).toMatchObject({
      category: 'marketing',
      merged: false,
    });
  });
});

describe('the record of a new name', () => {
  it('is one, about the company, with both names and how many courses', async () => {
    await add('Sales');
    await add('Sales');
    await rename({ from: 'SALES', to: 'Field sales' });
    expect(await records()).toEqual([
      {
        action: 'course.category_renamed',
        on: org,
        details: { category: 'Field sales', previousCategory: 'Sales', courses: '2' },
      },
    ]);
  });

  it('goes with the change: neither is there without the other', async () => {
    await add('Sales');
    await t.db.execute(sql`create function refuse() returns trigger language plpgsql as
      $$ begin raise exception 'no record'; end $$`);
    await t.db.execute(sql`create trigger refuse before insert on audit_events
      for each row when (new.action = 'course.category_renamed') execute function refuse()`);
    await expect(rename({ from: 'Sales', to: 'Field sales' })).rejects.toThrow();
    await t.db.execute(sql`drop trigger refuse on audit_events`);
    expect(await namesOf()).toEqual([['Sales', 1]]);
  });
});
