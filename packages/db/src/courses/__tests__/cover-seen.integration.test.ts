import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedCourse, stored, unnamed } from '../../__tests__/course-seeds.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../__tests__/test-db.js';
import { updateCourse, type CourseChanges } from '../authoring.js';
import { type CourseSeen } from '../changed-meanwhile.js';
import { findCoursePicture, removeCoursePicture, saveCoursePicture } from '../cover.js';

const PHOTO = { coverPhoto: 'desk-forest' };
const OTHER_VERSION = crypto.randomUUID();

let t: OpenTestDb;
let org: string;

beforeAll(async () => {
  t = await openTestDb();
  org = await seedOrganisation(t.db);
});
afterAll(() => t.close());

const upload = (id: string, text = 'theirs') =>
  saveCoursePicture(t.db, unnamed(org), id, {
    contentType: 'image/png',
    bytes: Buffer.from(text),
  });
const save = (id: string, changes: CourseChanges, was?: CourseSeen) =>
  updateCourse(t.db, unnamed(org), id, changes, was);

/** A course with a picture that someone uploaded, and which one it is. */
async function pictured() {
  const id = await seedCourse(t.db, org);
  const course = await upload(id);
  return { id, version: course && 'coverVersion' in course ? course.coverVersion : null };
}

const REFUSED = { status: 'changed_meanwhile', fields: ['coverVersion'] };

describe('a picture chosen for a course where someone else has uploaded one since', () => {
  it('refuses a second upload until it names the stored version', async () => {
    const { id, version } = await pictured();
    const mine = { contentType: 'image/png', bytes: Buffer.from('mine') } as const;
    expect(await saveCoursePicture(t.db, unnamed(org), id, mine, { coverVersion: null })).toEqual(
      REFUSED,
    );
    expect((await findCoursePicture(t.db, org, id))?.bytes.toString()).toBe('theirs');
    await saveCoursePicture(t.db, unnamed(org), id, mine, { coverVersion: version });
    expect((await findCoursePicture(t.db, org, id))?.bytes.toString()).toBe('mine');
  });

  it.each<[string, CourseChanges]>([
    ['a photo', PHOTO],
    ['an address', { thumbnailUrl: 'https://pictures.example.org/a.png' }],
  ])('is refused when it is %s, and the uploaded one stays', async (_, chosen) => {
    const { id, version } = await pictured();
    const changes = { title: 'Mine', ...chosen };
    expect(await save(id, changes, { coverVersion: null })).toEqual(REFUSED);
    expect(await save(id, changes, { coverVersion: OTHER_VERSION })).toEqual(REFUSED);
    expect(await stored.course(t.db, id)).toMatchObject({ coverVersion: version });
    expect((await findCoursePicture(t.db, org, id))?.bytes.toString()).toBe('theirs');
  });

  it('is named beside the other fields both changed', async () => {
    const { id } = await pictured();
    const was = { title: 'Old', coverVersion: null };
    expect(await save(id, { title: 'Mine', ...PHOTO }, was)).toEqual({
      status: 'changed_meanwhile',
      fields: ['title', 'coverVersion'],
    });
  });

  it('takes its place when it was seen', async () => {
    const { id, version } = await pictured();
    const result = await save(id, PHOTO, { coverVersion: version });
    expect(result).toMatchObject({ status: 'updated', course: { ...PHOTO, coverVersion: null } });
    expect(await findCoursePicture(t.db, org, id)).toBeUndefined();
  });

  it('takes its place for a caller that says nothing of what was seen', async () => {
    const { id } = await pictured();
    expect(await save(id, PHOTO)).toMatchObject({ status: 'updated', course: PHOTO });
  });

  it('is stored when the uploaded one that was seen is gone, and again after a lost answer', async () => {
    const { id, version } = await pictured();
    await removeCoursePicture(t.db, unnamed(org), id);
    for (const _ of ['first', 'again']) {
      const result = await save(id, PHOTO, { coverVersion: version });
      expect(result).toMatchObject({ status: 'updated', course: PHOTO });
    }
  });

  it.each<[string, CourseChanges]>([
    ['another field', { title: 'Mine' }],
    ['a photo taken away', { coverPhoto: null }],
  ])('does not matter to %s, which leaves the uploaded one', async (_, changes) => {
    const { id, version } = await pictured();
    const result = await save(id, changes, { coverVersion: null });
    expect(result).toMatchObject({ status: 'updated', course: { coverVersion: version } });
  });
});
