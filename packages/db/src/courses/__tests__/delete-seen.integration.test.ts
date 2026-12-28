import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { seedCourse, seedEnrolment } from '../../__tests__/course-seeds.js';
import { auditAbout, seedActor } from '../../__tests__/people.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../__tests__/test-db.js';
import { type AuditActor } from '../../audit.js';
import { deleteCourse } from '../delete.js';
import { findCourse } from '../authoring.js';

let t: OpenTestDb;
let org: string;
let author: AuditActor;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());
beforeEach(async () => {
  org = await seedOrganisation(t.db);
  author = await seedActor(t.db, org, 'author');
});

const aCourse = (published: boolean) => seedCourse(t.db, org, { title: 'Price talk', published });
const remove = (id: string, wasPublished?: boolean) =>
  deleteCourse(t.db, author, id, { wasPublished });
const isThere = async (id: string) => (await findCourse(t.db, org, id)) !== undefined;

describe('deleting a course that was a draft when it was seen', () => {
  it('leaves it alone when it was published since, and deletes it once that was seen', async () => {
    const id = await aCourse(true);
    expect(await remove(id, false)).toBe('published_meanwhile');
    expect(await isThere(id)).toBe(true);
    expect(await auditAbout(t.db, id)).toEqual([]);
    expect(await remove(id, true)).toBe('deleted');
    expect(await isThere(id)).toBe(false);
  });

  it.each([
    ['is a draft still', false, false],
    ['was published, and is a draft now', false, true],
    ['is published, and the caller does not say what it saw', true, undefined],
  ])('deletes it when it %s', async (_, published, seen) => {
    const id = await aCourse(published);
    expect(await remove(id, seen)).toBe('deleted');
  });

  it('says that it was published before it says that people are enrolled', async () => {
    const { courseId: id } = await seedEnrolment(t.db, org, { published: true });
    expect(await remove(id, false)).toBe('published_meanwhile');
    expect(await remove(id, true)).toBe('has_enrolments');
  });

  it('says nothing of the course of another organization', async () => {
    const id = await seedCourse(t.db, await seedOrganisation(t.db), { published: true });
    expect(await remove(id, false)).toBe('not_found');
    expect(await remove(randomUUID(), false)).toBe('not_found');
  });
});
