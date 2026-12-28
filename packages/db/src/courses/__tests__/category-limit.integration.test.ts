import { and, eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { unnamed } from '../../__tests__/course-seeds.js';
import { policy, seedActor } from '../../__tests__/people.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../__tests__/test-db.js';
import * as schema from '../../schema.js';
import { createCourse, updateCourse } from '../authoring.js';
import { MAX_COURSE_CATEGORIES } from '../category-limit.js';
import { copyCourse } from '../copy/index.js';
import { deleteCourse } from '../delete.js';
import { bareCourse } from '../file/__tests__/new-course.js';
import { addCourseFromFile } from '../file/write.js';
import { importDrafts } from '../import-drafts.js';
import { renameCourseCategory } from '../rename-category.js';
import { restoreCourse } from '../restore.js';
import { draft, importOf } from './drafts-to-make.js';

const { courses } = schema;
const FULL = { kind: 'categories', limit: MAX_COURSE_CATEGORIES };

let t: OpenTestDb;
let org: string;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());
beforeEach(async () => {
  org = await seedOrganisation(t.db);
});

/** One course in each of so many categories: `Subject 1`, `Subject 2` and so on. */
const fill = (categories: number) =>
  t.db.execute(sql`insert into courses (organisation_id, title, category)
    select ${org}::uuid, 'Course ' || n, 'Subject ' || n from generate_series(1, ${categories}::int) n`);
const add = (category: string | null, title = 'New') =>
  createCourse(t.db, unnamed(org), { title, description: null, category, content: null });
const move = (id: string, category: string | null) =>
  updateCourse(t.db, unnamed(org), id, { category });
const rename = (from: string, to: string) => renameCourseCategory(t.db, unnamed(org), { from, to });
const idIn = async (category: string) => {
  const mine = and(eq(courses.organisationId, org), eq(courses.category, category));
  return (await t.db.select({ id: courses.id }).from(courses).where(mine))[0].id;
};
const count = async () => {
  const names = await t.db
    .selectDistinct({ name: sql`lower(${courses.category})` })
    .from(courses)
    .where(and(eq(courses.organisationId, org), sql`${courses.category} is not null`));
  return names.length;
};
const importing = async (...drafts: ReturnType<typeof draft>[]) =>
  importDrafts(t.db, await seedActor(t.db, org, 'author'), policy('courses'), importOf(drafts));

describe('a company with as many categories as it can have', () => {
  beforeEach(() => fill(MAX_COURSE_CATEGORIES));

  const WAYS: Record<string, (category: string) => Promise<unknown>> = {
    'a new course': (category) => add(category),
    'a course that is moved': async (category) => {
      const id = (await add('Subject 1'))!.id;
      return move(id, category);
    },
    'a course as a file': (category) =>
      addCourseFromFile(t.db, unnamed(org), bareCourse({ category })),
    'a file of courses': (category) => importing(draft('One'), draft('Two', category)),
  };

  it.each(Object.entries(WAYS))('gets no other one with %s', async (_name, way) => {
    const before = await t.db.$count(courses, eq(courses.organisationId, org));
    await expect(way('One too many')).rejects.toMatchObject(FULL);
    expect(await count()).toBe(MAX_COURSE_CATEGORIES);
    // The course that would have been moved is there before.
    const made = (await t.db.$count(courses, eq(courses.organisationId, org))) - before;
    expect(made).toBe(way === WAYS['a course that is moved'] ? 1 : 0);
  });

  it.each(Object.entries(WAYS))('takes %s into one that is there', async (_name, way) => {
    await way('SUBJECT 2');
    expect(await count()).toBe(MAX_COURSE_CATEGORIES);
  });

  it('takes a course without a category, and a copy of one that has one', async () => {
    expect(await add(null)).toMatchObject({ category: null });
    const copy = await copyCourse(t.db, unnamed(org), await idIn('Subject 3'));
    expect(copy).toMatchObject({ course: { category: 'Subject 3' } });
  });

  it('lets the last course of a category take a new one along: they stay as many', async () => {
    expect(await move(await idIn('Subject 4'), 'New')).toMatchObject({ status: 'updated' });
    expect(await count()).toBe(MAX_COURSE_CATEGORIES);
  });

  it('can rename one, and has room again once two are one', async () => {
    expect(await rename('Subject 5', 'Other')).toMatchObject({ status: 'renamed' });
    await expect(add('One too many')).rejects.toMatchObject(FULL);
    const merged = { from: 'Other', to: 'Subject 6', merge: true };
    await renameCourseCategory(t.db, unnamed(org), merged);
    expect(await add('Fits')).toMatchObject({ category: 'Fits' });
  });

  it('counts those of deleted courses, which can come back with them', async () => {
    const id = await idIn('Subject 7');
    await deleteCourse(t.db, unnamed(org), id);
    await expect(add('One too many')).rejects.toMatchObject(FULL);
    expect(await restoreCourse(t.db, unnamed(org), id)).toMatchObject({ status: 'restored' });
    expect(await count()).toBe(MAX_COURSE_CATEGORIES);
  });

  it('leaves every other company alone', async () => {
    org = await seedOrganisation(t.db);
    expect(await add('One too many')).toMatchObject({ category: 'One too many' });
  });

  it('says that a file was imported before, also when there is no room any more', async () => {
    const asked = importOf([draft('Fire', 'Subject 1')]);
    const author = await seedActor(t.db, org, 'author');
    const run = () => importDrafts(t.db, author, policy('courses'), asked);
    expect(await run()).toMatchObject({ status: 'made' });
    await rename('Subject 1', 'Renamed');
    expect(await run()).toEqual({ status: 'already_made', courses: 1 });
  });
});

describe('the last free places', () => {
  it('go to what fits, and a file that brings more is refused as a whole', async () => {
    await fill(MAX_COURSE_CATEGORIES - 2);
    const three = [draft('A', 'One'), draft('B', 'Two'), draft('C', 'Three')];
    await expect(importing(...three)).rejects.toMatchObject(FULL);
    expect(await count()).toBe(MAX_COURSE_CATEGORIES - 2);
    // Letter case does not make another category, so these are two.
    const two = [draft('A', 'One'), draft('B', 'Two'), draft('C', 'TWO')];
    expect(await importing(...two)).toMatchObject({ status: 'made' });
    expect(await count()).toBe(MAX_COURSE_CATEGORIES);
  });
});

describe('a company that had more before there was a limit', () => {
  beforeEach(() => fill(MAX_COURSE_CATEGORIES + 50));

  it('keeps them, files courses in them, renames and deletes, and gets no new one', async () => {
    const id = await idIn('Subject 1');
    expect(await move(id, 'Subject 2')).toMatchObject({ status: 'updated' });
    expect(await rename('Subject 3', 'Renamed')).toMatchObject({ status: 'renamed' });
    expect(await move(await idIn('Subject 4'), 'Other')).toMatchObject({ status: 'updated' });
    expect(await deleteCourse(t.db, unnamed(org), await idIn('Subject 5'))).toBe('deleted');
    await expect(add('One too many')).rejects.toMatchObject(FULL);
    expect(await count()).toBe(MAX_COURSE_CATEGORIES + 49);
  });
});
