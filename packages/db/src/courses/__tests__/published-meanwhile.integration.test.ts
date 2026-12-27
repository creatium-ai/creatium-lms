import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedCourse, stored, unnamed } from '../../__tests__/course-seeds.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../__tests__/test-db.js';
import * as schema from '../../schema.js';
import { updateCourse, type CourseChanges } from '../authoring.js';

const { auditEvents } = schema;
const DETAILS = {
  title: 'Safety',
  description: 'About it',
  objectives: ['Ask', 'Listen'],
  category: 'Sales',
  coverPhoto: 'desk-forest',
} as const;
const LINK = {
  kind: 'link',
  contentUrl: 'https://example.test/other',
  completionRule: 'on_confirm',
} as const;

let t: OpenTestDb;
let org: string;

beforeAll(async () => {
  t = await openTestDb();
  org = await seedOrganisation(t.db);
});
afterAll(() => t.close());

const seed = (published: boolean) => seedCourse(t.db, org, { ...DETAILS, published });
const save = (id: string, changes: CourseChanges, wasPublished?: boolean) =>
  updateCourse(t.db, unnamed(org), id, changes, { wasPublished });
const recordsOf = (id: string) =>
  t.db.select({ action: auditEvents.action }).from(auditEvents).where(eq(auditEvents.targetId, id));

describe('the details of a draft that is published by now', () => {
  it.each<[string, CourseChanges]>([
    ['a name', { title: 'Mine' }],
    ['a description', { description: null }],
    ['a line of what people learn', { objectives: ['Ask'] }],
    ['a category', { category: null }],
    ['a photo', { coverPhoto: 'team-table' }],
    ['the order of its lessons', { inOrder: true }],
    ['what it opens', { content: LINK }],
  ])('are refused with another value of %s, and nothing is written', async (_of, changes) => {
    const id = await seed(true);
    const before = await stored.course(t.db, id);

    expect(await save(id, { ...DETAILS, ...changes }, false)).toEqual({
      status: 'published_meanwhile',
    });

    expect(await stored.course(t.db, id)).toEqual(before);
    expect(await recordsOf(id)).toEqual([]);
  });

  it('are taken without a word when they are what is there, and leave no record', async () => {
    const id = await seed(true);
    expect(await save(id, DETAILS, false)).toMatchObject({ status: 'updated', course: DETAILS });
    expect(await recordsOf(id)).toEqual([]);
  });

  it('are changed on purpose, and for a caller that says nothing', async () => {
    const id = await seed(true);
    expect(await save(id, { title: 'Meant' }, true)).toMatchObject({ course: { title: 'Meant' } });
    expect(await save(id, { title: 'Silent' })).toMatchObject({ course: { title: 'Silent' } });
  });

  it('are changed while the course is still a draft', async () => {
    const id = await seed(false);
    expect(await save(id, { title: 'Mine' }, false)).toMatchObject({ course: { title: 'Mine' } });
  });

  it('name the fields someone else changed first, when there are any', async () => {
    const id = await seed(true);
    const was = { title: 'Old', wasPublished: false };
    expect(await updateCourse(t.db, unnamed(org), id, { title: 'Mine' }, was)).toEqual({
      status: 'changed_meanwhile',
      fields: ['title'],
    });
  });
});
