import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedCourse, stored, unnamed } from '../../__tests__/course-seeds.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../__tests__/test-db.js';
import * as schema from '../../schema.js';
import { updateCourse, type CourseChanges } from '../authoring.js';
import { findCoursePicture, saveCoursePicture } from '../cover.js';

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

describe('a picture of their own for a draft that is published by now', () => {
  const picture = { contentType: 'image/png', bytes: Buffer.from('x') } as const;
  const send = (id: string, wasPublished?: boolean) =>
    saveCoursePicture(t.db, unnamed(org), id, picture, { coverVersion: null, wasPublished });
  const versionOf = async (id: string) => (await stored.course(t.db, id)).coverVersion;

  it('is refused, and nothing of it is there until it is sent on purpose', async () => {
    const id = await seed(true);
    const before = await stored.course(t.db, id);

    expect(await send(id, false)).toEqual({ status: 'published_meanwhile' });
    expect(await stored.course(t.db, id)).toEqual(before);
    expect(await findCoursePicture(t.db, org, id)).toBeUndefined();
    expect(await recordsOf(id)).toEqual([]);

    expect(await send(id, true)).toMatchObject({ id, coverPhoto: null });
    const { version } = (await findCoursePicture(t.db, org, id)) ?? {};
    expect(version).toBeTruthy();
    expect(await versionOf(id)).toBe(version);
  });

  it('leaves the one that is there as it is', async () => {
    const id = await seed(true);
    await send(id);
    const version = await versionOf(id);
    const replacement = { ...picture, bytes: Buffer.from('replacement') };
    const replace = (wasPublished: boolean) =>
      saveCoursePicture(t.db, unnamed(org), id, replacement, { coverVersion: null, wasPublished });

    expect(await send(id, false)).toMatchObject({ id, coverVersion: version });
    expect(await replace(false)).toEqual({ status: 'published_meanwhile' });
    expect(await replace(true)).toEqual({ status: 'changed_meanwhile', fields: ['coverVersion'] });
    expect(await versionOf(id)).toBe(version);
    expect(await findCoursePicture(t.db, org, id)).toMatchObject({ version });
  });

  it.each([
    ['a course that is still a draft', false, false],
    ['a caller that says nothing', true, undefined],
  ])('goes in for %s', async (_for, published, wasPublished) => {
    const id = await seed(published);
    expect(await send(id, wasPublished)).toMatchObject({ id });
    expect(await versionOf(id)).toBeTruthy();
  });

  it('has no course to go to in another company', async () => {
    const actor = unnamed(await seedOrganisation(t.db));
    const id = await seed(true);
    expect(
      await saveCoursePicture(t.db, actor, id, picture, {
        coverVersion: null,
        wasPublished: false,
      }),
    ).toBeUndefined();
  });
});
