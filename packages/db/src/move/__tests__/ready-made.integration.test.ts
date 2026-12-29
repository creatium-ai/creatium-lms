import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { openTestDb, type OpenTestDb } from '../../__tests__/test-db.js';
import { updateCourse } from '../../courses/authoring.js';
import { deleteCourse } from '../../courses/delete.js';
import { restoreCourse } from '../../courses/restore.js';
import { giveReadyCourses } from '../../courses/give-ready-courses.js';
import { recordAllLearnersFile, recordLearnersFile } from '../../courses/learners-file.js';
import { type ReadyCourse } from '../../courses/ready-courses.js';
import { setLibraryItemArchived } from '../../library/change.js';
import * as schema from '../../schema.js';
import { cancelMoveIn, finishMoveIn, startMoveIn } from '../arrive.js';
import { countMovedRows, type MovedCounts } from '../count.js';
import { arrive, newLms, ROLE } from './arriving.js';
import { copyOf, seedCompany, type Copy } from './copy.js';

const { courseItems, courses, libraryItems, organisations, roleAssignments, users } = schema;
const EMAIL = 'mover@example.test';

const ready = (title: string): ReadyCourse => ({
  title,
  description: null,
  category: null,
  objectives: [],
  modules: [
    {
      title: 'Lessons',
      items: [{ type: 'video', title, description: null, url: `https://example.org/${title}` }],
    },
  ],
});
const SET: [ReadyCourse, ReadyCourse] = [ready('Fire'), ready('Water')];

let old: OpenTestDb;
let oak: string;
let copy: Copy;
let counts: MovedCounts;
let t: OpenTestDb;
let adminId: string;
let own: string;

beforeAll(async () => {
  old = await openTestDb();
  oak = await seedCompany(old.db);
  const [mover] = await old.db
    .insert(users)
    .values({ organisationId: oak, email: EMAIL, displayName: 'Mover', status: 'active' })
    .returning();
  await old.db
    .insert(roleAssignments)
    .values({ organisationId: oak, userId: mover.id, role: ROLE });
  copy = await copyOf(old.db, oak);
  counts = await countMovedRows(old.db, oak);
});
afterAll(() => old.close());

const install = (organisationId: string) => ({ organisationId, id: null, requestId: null });

beforeEach(async () => {
  t = await openTestDb();
  adminId = await newLms(t.db, EMAIL);
  [{ id: own }] = await t.db.select().from(organisations);
  await giveReadyCourses(t.db, install(own), SET);
});
afterEach(() => t.close());

const start = () => startMoveIn(t.db, { adminId, company: copy.organisations[0] });
const finish = () => finishMoveIn(t.db, { adminId, organisationId: oak, role: ROLE, counts });
const admin = () => ({ organisationId: own, id: adminId, requestId: null });
const ownCourses = () => t.db.select().from(courses).where(eq(courses.organisationId, own));

describe('moving into an LMS that was given ready-made courses', () => {
  it('takes them as nothing, before and during the move', async () => {
    expect(await ownCourses()).toHaveLength(2);
    await arrive(t.db, adminId, copy);
    expect(await finish()).toEqual({ status: 'finished' });
    expect(await copyOf(t.db, oak)).toMatchObject({ courses: copy.courses });
    expect(await ownCourses()).toEqual([]);
  });

  it('leaves them there when the move is canceled', async () => {
    await start();
    expect(await cancelMoveIn(t.db, adminId)).toBe('canceled');
    expect(await ownCourses()).toHaveLength(2);
  });

  it('takes them as nothing after a person only took the list of who has one', async () => {
    const [course] = await ownCourses();
    await recordLearnersFile(t.db, admin(), course.id, { filter: 'all', rows: '0' });
    await recordAllLearnersFile(t.db, admin(), { filter: 'all', lines: '0' });
    expect(await start()).toBe('started');
  });

  it('refuses when a person changed one, and does not touch it', async () => {
    const [course] = await ownCourses();
    await updateCourse(t.db, admin(), course.id, { title: 'Ours' });
    expect(await start()).toBe('not_empty');
    expect((await ownCourses()).map(({ title }) => title)).toContain('Ours');
  });

  it('refuses when a person changed one during the move', async () => {
    await arrive(t.db, adminId, copy);
    const [course] = await ownCourses();
    await updateCourse(t.db, admin(), course.id, { title: 'Ours' });
    expect(await finish()).toEqual({ status: 'not_empty' });
    expect(await ownCourses()).toHaveLength(2);
  });

  it('refuses when a person changed the library, or asked for the courses themselves', async () => {
    const [item] = await t.db
      .select()
      .from(libraryItems)
      .where(eq(libraryItems.organisationId, own));
    await setLibraryItemArchived(t.db, admin(), item.id, true);
    expect(await start()).toBe('not_empty');
    await t.db.delete(courseItems).where(eq(courseItems.libraryItemId, item.id));
    await t.db.delete(libraryItems).where(eq(libraryItems.id, item.id));
    expect(await start()).toBe('started');
    await cancelMoveIn(t.db, adminId);
    await giveReadyCourses(t.db, admin(), [ready('Wind')]);
    expect(await start()).toBe('not_empty');
  });

  it('refuses a course the audit log knows nothing of', async () => {
    await t.db.insert(courses).values({ organisationId: own, title: 'Mine' });
    expect(await start()).toBe('not_empty');
  });

  it('starts when a person deleted one: nothing of theirs is left', async () => {
    const [course] = await ownCourses();
    expect(await deleteCourse(t.db, admin(), course.id)).toBe('deleted');
    expect(await start()).toBe('started');
    await cancelMoveIn(t.db, adminId);
    await arrive(t.db, adminId, copy);
    expect(await finish()).toEqual({ status: 'finished' });
    expect(await ownCourses()).toEqual([]);
  });

  it('refuses when that person brought it back during the move', async () => {
    const [course] = await ownCourses();
    await deleteCourse(t.db, admin(), course.id);
    await arrive(t.db, adminId, copy);
    await restoreCourse(t.db, admin(), course.id);
    expect(await finish()).toEqual({ status: 'not_empty' });
  });
});
