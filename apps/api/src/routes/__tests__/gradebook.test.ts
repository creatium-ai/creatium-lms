import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { ErrorBody, Gradebook, MyCourseGrades } from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import {
  commitCounting,
  hideItem,
  launchScorm,
  seedInModules,
  seedPerson,
  seedScormPackage,
  type InModules,
} from '@open-lms/db/testing';
import {
  openWorld,
  place,
  seedTree,
  type Caller,
  type Tree,
  type World,
} from '../../__tests__/org-tree-world.js';

const LESSON = {
  kind: 'scorm',
  contentUrl: null,
  completionRule: 'content_reports',
} as const;
const OFF = { enabled: false };

let w: World;
let tree: Tree;
let admin: Caller;
/** Holds manager over Sales only. */
let manager: Caller;
let author: Caller;
let bo: Caller;
let course: InModules;

async function score(userId: string, item: number, scoreScaled: number) {
  const { tokenHash } = await launchScorm(
    w.db,
    { ...course, userId },
    { itemId: course.items[item] },
  );
  const result = { success: 'passed', scoreRaw: null, scoreScaled } as const;
  await commitCounting(w.db, tokenHash, {}, result);
}

const name = (userId: string, displayName: string) =>
  w.db.update(schema.users).set({ displayName }).where(eq(schema.users.id, userId));

async function enrol(userId: string, unit: string) {
  await place(w.db, tree.org, unit, userId);
  await w.db
    .insert(schema.enrolments)
    .values({ organisationId: tree.org, userId, courseId: course.courseId });
}

beforeAll(async () => {
  w = await openWorld();
  tree = await seedTree(w.db);
  admin = await w.signedIn(tree.org, 'admin');
  author = await w.signedIn(tree.org, 'author');
  manager = await w.signedIn(tree.org);
  bo = await w.signedIn(tree.org);
  await w.giveOver(tree.org, manager.id, tree.sales);
  course = await seedInModules(w.db, tree.org, [
    { ...LESSON, title: '=First' },
    { ...LESSON, title: 'Second' },
    { ...LESSON, title: 'Second' },
  ]);
  for (const itemId of course.items) {
    await seedScormPackage(w.db, tree.org, course.courseId, { target: { itemId } });
  }
  await name(course.userId, '=Ada');
  await name(bo.id, 'Bo');
  await enrol(bo.id, tree.leeds);
  await score(course.userId, 0, 1);
  await score(course.userId, 1, 0.5);
  await score(course.userId, 2, 0);
  await score(bo.id, 1, 0.4);
});
afterAll(() => w.close());

const settingsPath = () => `/courses/${course.courseId}/grade-settings`;
const bookPath = () => `/progress/courses/${course.courseId}/gradebook`;
const weights = (...all: number[]) => ({
  enabled: true,
  weights: course.items.map((itemId, index) => ({ itemId, weight: all[index] })),
});
const change = (settings: object, was: object, by = admin) =>
  w.as(by).put(settingsPath()).send({ settings, was });
async function book(query: Record<string, string> = {}, by = admin) {
  const res = await w.as(by).get(bookPath()).query(query).expect(200);
  return Gradebook.parse(res.body);
}
const gradesOf = async (by = admin) =>
  Object.fromEntries((await book({}, by)).items.map((row) => [row.displayName, row.grade]));
const mine = async (by: Caller) => {
  const res = await w.as(by).get(`/me/courses/${course.courseId}/grades`).expect(200);
  return MyCourseGrades.parse(res.body);
};

describe('the gradebook of a course', () => {
  it('has scores but no grade while grades are off, and tells the learner nothing', async () => {
    const { enabled, lessons, items } = await book();
    expect(enabled).toBe(false);
    expect(lessons.map(({ title }) => title)).toEqual(['=First', 'Second', 'Second']);
    expect(items.map(({ grade }) => grade)).toEqual([{ status: 'off' }, { status: 'off' }]);
    expect(items[1].scores).toMatchObject([{ lessonId: course.items[1], scaled: 0.4 }]);
    expect(await mine(bo)).toEqual(OFF);
  });

  it('works grades out again when weights change, and leaves missing scores out', async () => {
    await change(weights(1, 1, 1), OFF).expect(200);
    expect(await gradesOf()).toEqual({
      '=Ada': { status: 'graded', score: 0.5 },
      Bo: { status: 'pending', missing: [course.items[0], course.items[2]], soFar: 0.4 },
    });
    await change(weights(3, 1, 0), weights(1, 1, 1)).expect(200);
    expect(await gradesOf()).toMatchObject({
      '=Ada': { status: 'graded', score: 0.875 },
      Bo: { status: 'pending', soFar: 0.4 },
    });
  });

  it('gives the learner only their own scores', async () => {
    const own = await mine(bo);
    expect(own).toMatchObject({ enabled: true, grade: { soFar: 0.4 }, scores: [{ scaled: 0.4 }] });
    expect(JSON.stringify(own)).not.toContain('Ada');
    await w.as(manager).get(`/me/courses/${course.courseId}/grades`).expect(403);
  });

  it('shows a manager their own people, and an author or learner nobody', async () => {
    expect(Object.keys(await gradesOf(manager))).toEqual(['Bo']);
    for (const caller of [author, bo]) {
      await w.as(caller).get(bookPath()).expect(403);
      await w.as(caller).get(`${bookPath()}/export`).expect(403);
    }
    await w.as(manager).get(settingsPath()).expect(403);
    await change(weights(1, 1, 1), weights(3, 1, 0), manager).expect(403);
  });

  it('is searched by name and read in pages', async () => {
    expect((await book({ search: 'bo' })).items.map((row) => row.displayName)).toEqual(['Bo']);
    const first = await book({ limit: '1' });
    expect(first.items[0].displayName).toBe('=Ada');
    const second = await book({ limit: '1', cursor: first.nextCursor ?? '' });
    expect([second.items[0].displayName, second.nextCursor]).toEqual(['Bo', null]);
    await w.as(admin).get(bookPath()).query({ cursor: 'x' }).expect(400);
  });

  it('is a file that runs nothing in a spreadsheet, and says who took it', async () => {
    const res = await w.as(admin).get(`${bookPath()}/export`).expect(200);
    expect(res.headers['content-disposition']).toBe('attachment; filename=gradebook.csv');
    expect(res.text.trimEnd().split('\r\n')).toEqual([
      `\ufeff"Name","'=First","Second","Second (2)","Course grade"`,
      `"'=Ada","100%, passed","50%, passed","0%, passed","87%"`,
      '"Bo","","40%, passed","","40% so far"',
    ]);
    const taken = await w.db
      .select()
      .from(schema.auditEvents)
      .where(eq(schema.auditEvents.action, 'course.learners_exported'));
    expect(taken).toMatchObject([{ actorId: admin.id, details: { filter: 'all', rows: '2' } }]);
  });

  it('refuses settings that count nothing, a wrong weight, or that were changed meanwhile', async () => {
    const now = weights(3, 1, 0);
    await change(weights(0, 0, 0), now).expect(400);
    await change(weights(1.5, 1, 1), now).expect(400);
    await change(weights(101, 1, 1), now).expect(400);
    const late = await change(weights(1, 1, 1), OFF).expect(409);
    expect(ErrorBody.parse(late.body).error.code).toBe('conflict');
  });

  it('drops a lesson that was taken out, with its scores', async () => {
    await hideItem(w.db, course.items[0]);
    const { lessons, items } = await book();
    expect(lessons).toHaveLength(2);
    expect(items[0]).toMatchObject({ grade: { status: 'graded', score: 0.5 } });
    expect(items[0].scores.map(({ lessonId }) => lessonId)).not.toContain(course.items[0]);
  });

  it('reads no more often for many people than for few', async () => {
    const sent = vi.spyOn(w.db, 'select');
    const reads = async () => {
      sent.mockClear();
      await book({ limit: '100' });
      return sent.mock.calls.length;
    };
    const few = await reads();
    for (let person = 0; person < 30; person += 1) {
      const userId = await seedPerson(w.db, tree.org, { status: 'active' });
      await enrol(userId, tree.support);
    }
    expect(await reads()).toBe(few);
    expect(few).toBeGreaterThan(0);
  });
});
