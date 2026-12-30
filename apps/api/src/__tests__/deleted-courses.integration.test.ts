import { eq, sql } from 'drizzle-orm';
import { deleteCourse, schema } from '@open-lms/db';
import {
  openTestDb,
  PAGE_ITEM,
  seedCourse,
  seedItem,
  seedModule,
  seedOrganisation,
  seedPage,
  unnamed,
  type OpenTestDb,
} from '@open-lms/db/testing';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { type Log } from '../http/request-context.js';
import { startPageSweep } from '../lesson-pages/sweep.js';

const { courses, lessonPages } = schema;

let t: OpenTestDb;
let org: string;

beforeAll(async () => {
  t = await openTestDb();
  org = await seedOrganisation(t.db);
});
afterAll(() => t.close());

/** A course with a page, both left alone for longer than either is kept. */
async function oldCourse(title: string): Promise<{ courseId: string; pageId: string }> {
  const empty = { kind: null, contentUrl: null, completionRule: null, published: false };
  const courseId = await seedCourse(t.db, org, { title, ...empty });
  const { pageId } = await seedPage(t.db, org);
  const module = await seedModule(t.db, { organisationId: org, courseId });
  await seedItem(t.db, module, 0, { ...PAGE_ITEM, pageId });
  await deleteCourse(t.db, unnamed(org), courseId);
  const long = sql`now() - interval '40 days'`;
  await t.db.update(courses).set({ deletedAt: long }).where(eq(courses.id, courseId));
  await t.db.update(lessonPages).set({ updatedAt: long }).where(eq(lessonPages.id, pageId));
  return { courseId, pageId };
}

it('removes old deleted courses first and their pages after them, and logs no more than ids', async () => {
  const [stuck, gone] = [await oldCourse('Stuck'), await oldCourse('Gone')];
  await t.db.execute(sql`create function stuck() returns trigger language plpgsql as $$
    begin if old.title = 'Stuck' then raise 'stuck'; end if; return old; end $$`);
  await t.db.execute(
    sql`create trigger stuck before delete on courses for each row execute function stuck()`,
  );
  const lines: Parameters<Log>[0][] = [];
  const stop = startPageSweep(t.db, (line) => void lines.push(line));
  try {
    await vi.waitFor(() =>
      expect(lines.map(({ msg }) => msg)).toContain('unused lesson pages removed'),
    );
  } finally {
    stop();
  }
  expect(lines).toMatchObject([
    {
      level: 'error',
      msg: 'deleted course not removed, it will be tried again',
      courseId: stuck.courseId,
      organisationId: org,
    },
    { level: 'info', msg: 'deleted courses removed for good', courses: 1 },
    { level: 'info', msg: 'unused lesson pages removed', pages: 1 },
  ]);
  expect(JSON.stringify(lines)).not.toMatch(/Stuck|Gone/);
  expect(await t.db.select({ id: lessonPages.id }).from(lessonPages)).toEqual([
    { id: stuck.pageId },
  ]);
  expect(gone.courseId).not.toBe(stuck.courseId);
});

it('does not stop the sweep of pages when the database fails it', async () => {
  const lines: Parameters<Log>[0][] = [];
  const closed = await openTestDb();
  await closed.close();
  const stop = startPageSweep(closed.db, (line) => void lines.push(line));
  await vi.waitFor(() => expect(lines).toHaveLength(4));
  stop();
  expect(lines.map(({ msg }) => msg)).toEqual([
    'background job tracking unavailable',
    'removed lesson sweep failed',
    'deleted course sweep failed',
    'lesson page sweep failed',
  ]);
});
