import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hideItem, seedInModules } from '../../__tests__/course-item-seeds.js';
import { seedCourse } from '../../__tests__/course-seeds.js';
import { seedItem } from '../../__tests__/module-seeds.js';
import { openTestDb, seedOrganisation, seedPerson } from '../../__tests__/test-db.js';
import { attempts, courses, enrolments } from '../../schema.js';
import { listMyCourses, summariseMyCourses } from '../lists.js';
import { readMySummary } from '../my-summary.js';

type TestDatabase = Awaited<ReturnType<typeof openTestDb>>;

const ASOF = new Date('2027-01-15T12:00:00Z');
const at = (text: string) => new Date(`${text}T00:00:00Z`);

let t: TestDatabase;
let organisationId: string;

beforeAll(async () => {
  t = await openTestDb();
  organisationId = await seedOrganisation(t.db);
});

afterAll(async () => {
  await t.close();
});

interface Course {
  title: string;
  published?: boolean;
  completedAt?: Date;
  completedDay?: string;
  completedReason?: string;
  removedAt?: Date;
  dueAt?: Date;
  /** Left out: never opened. */
  attempt?: { progress: number; timeSpentSeconds: number; lastActivityAt: Date };
}

async function enrol(userId: string, course: Course): Promise<string> {
  const { title, published = true, attempt, ...dates } = course;
  const courseId = await seedCourse(t.db, organisationId, { title, published });
  const [{ id }] = await t.db
    .insert(enrolments)
    .values({ organisationId, userId, courseId, ...dates })
    .returning();
  if (attempt) {
    await t.db.insert(attempts).values({ organisationId, enrolmentId: id, ...attempt });
  }
  return id;
}

const summaryOf = (userId: string) =>
  readMySummary(t.db, {
    organisationId,
    userId,
    asOf: ASOF,
    months: 6,
    recent: 4,
    dueSoonDays: 14,
  });

async function busyPerson(): Promise<string> {
  const me = await seedPerson(t.db, organisationId);
  const seen = (day: string, progress: number) => ({
    progress,
    timeSpentSeconds: 60,
    lastActivityAt: at(day),
  });
  await enrol(me, { title: 'Untouched' });
  await enrol(me, { title: 'Begun', attempt: seen('2027-01-10', 0.4) });
  await enrol(me, {
    title: 'Done',
    completedAt: at('2027-01-01'),
    attempt: seen('2027-01-12', 0.9),
  });
  await enrol(me, { title: 'Retired', published: false, completedAt: at('2026-08-01') });
  await enrol(me, { title: 'Long ago', completedAt: at('2026-07-31') });
  await enrol(me, { title: 'Draft', published: false, attempt: seen('2027-01-14', 0.5) });
  await enrol(me, { title: 'Taken away', removedAt: ASOF, attempt: seen('2027-01-14', 0.5) });
  return me;
}

describe('what a person’s own courses add up to', () => {
  it('counts what their list shows, and only that', async () => {
    const me = await busyPerson();
    await enrol(await seedPerson(t.db, organisationId), {
      title: 'Not mine',
      completedAt: at('2027-01-02'),
      attempt: { progress: 1, timeSpentSeconds: 999, lastActivityAt: at('2027-01-02') },
    });

    const summary = await summaryOf(me);

    expect(summary.courses).toEqual({
      total: 5,
      notStarted: 1,
      inProgress: 1,
      completed: 3,
      ended: 0,
    });
    expect(summary.courses).toEqual(await summariseMyCourses(t.db, { organisationId, userId: me }));
    const list = await listMyCourses(t.db, { organisationId, userId: me, limit: 50 });
    expect(summary.courses.total).toBe(list.items.length);
    expect(summary.timeSpentSeconds).toBe(120);
  });

  it('puts a completion in its UTC month, over the turn of the year', async () => {
    const { months } = await summaryOf(await busyPerson());
    // The first of August counts; the last of July is a month too far back.
    expect(months).toEqual([
      { month: '2026-08', completed: 1 },
      { month: '2026-09', completed: 0 },
      { month: '2026-10', completed: 0 },
      { month: '2026-11', completed: 0 },
      { month: '2026-12', completed: 0 },
      { month: '2027-01', completed: 1 },
    ]);
  });

  it('lists the courses they were in last, a completed one as wholly done', async () => {
    const { recent } = await summaryOf(await busyPerson());
    expect(recent.map(({ title, state, progress }) => [title, state, progress])).toEqual([
      ['Done', 'completed', 1],
      ['Begun', 'in_progress', 0.4],
      ['Retired', 'completed', 1],
      ['Long ago', 'completed', 1],
    ]);
  });

  it('counts both marks in the chosen month and keeps only the visit in recent activity', async () => {
    const me = await seedPerson(t.db, organisationId);
    const completedAt = new Date('2026-12-31T22:00:00Z');
    const completedDay = '2027-01-01';
    const mark = { completedAt, completedDay, completedReason: 'Seen in class' };
    await enrol(me, { title: 'Unopened', ...mark });
    const lastActivityAt = new Date('2026-12-31T20:00:00Z');
    const attempt = { progress: 0.5, timeSpentSeconds: 10, lastActivityAt };
    await enrol(me, { title: 'Visited', ...mark, attempt });
    const { courses, months, recent } = await summaryOf(me);
    expect(courses.completed).toBe(2);
    expect(months.slice(-2)).toEqual([
      { month: '2026-12', completed: 0 },
      { month: '2027-01', completed: 2 },
    ]);
    expect(recent).toMatchObject([{ title: 'Visited', lastActivityAt }]);
    expect(recent[0]).not.toHaveProperty('completedDay');
  });

  it('finds unfinished work older than the four recent completions', async () => {
    const me = await seedPerson(t.db, organisationId);
    await enrol(me, {
      title: 'Older',
      attempt: { progress: 0.3, timeSpentSeconds: 10, lastActivityAt: at('2027-01-01') },
    });
    const [older] = (await summaryOf(me)).recent;
    for (const title of ['A', 'B', 'C', 'D']) {
      await enrol(me, { title, completedAt: at('2027-01-10') });
    }
    const result = await summaryOf(me);
    expect(older).toBeDefined();
    expect(result.lastUnfinishedCourseId).toBe(older?.courseId);
    expect(result.recent).toHaveLength(4);
    expect(result.recent.every((item) => item.state === 'completed')).toBe(true);
  });

  it('lists the same four of five courses of the same moment, by id', async () => {
    const me = await seedPerson(t.db, organisationId);
    const attempt = { progress: 0.5, timeSpentSeconds: 1, lastActivityAt: at('2027-01-05') };
    for (const title of ['A', 'B', 'C', 'D', 'E']) {
      await enrol(me, { title, attempt });
    }
    const { items } = await listMyCourses(t.db, { organisationId, userId: me, limit: 50 });
    const firstFour = items
      .map(({ course }) => course.id)
      .sort()
      .slice(0, 4);
    const { recent } = await summaryOf(me);
    expect(recent.map(({ courseId }) => courseId)).toEqual(firstFour);
  });

  it('counts a course opened more than once by its latest attempt', async () => {
    const me = await seedPerson(t.db, organisationId);
    const first = { progress: 0.2, timeSpentSeconds: 30, lastActivityAt: at('2027-01-03') };
    const enrolmentId = await enrol(me, { title: 'Again', attempt: first });
    await t.db.insert(attempts).values({
      organisationId,
      enrolmentId,
      number: 2,
      progress: 0.7,
      timeSpentSeconds: 50,
      lastActivityAt: at('2027-01-04'),
    });
    const summary = await summaryOf(me);
    expect(summary.courses).toMatchObject({ total: 1, inProgress: 1 });
    expect(summary.recent).toMatchObject([{ title: 'Again', progress: 0.7 }]);
    expect(summary.timeSpentSeconds).toBe(50);
  });

  it('says which completed courses have lessons added since, until they are done', async () => {
    const who = await seedInModules(t.db, organisationId, [{}]);
    const { userId } = who;
    const done = { organisationId, enrolmentId: who.id, progress: 1, completedAt: ASOF };
    await t.db.update(enrolments).set({ completedAt: ASOF }).where(eq(enrolments.id, who.id));
    await t.db.insert(attempts).values([done, { ...done, number: 2, itemId: who.items[0] }]);
    const [first] = (await summaryOf(userId)).recent;
    expect(await summaryOf(userId)).toMatchObject({ reopened: 0, courses: { completed: 1 } });
    expect(first).not.toHaveProperty('added');

    const added = await seedItem(t.db, who.module, 1);
    expect(await summaryOf(userId)).toMatchObject({
      reopened: 1,
      lastUnfinishedCourseId: who.courseId,
      courses: { total: 1, inProgress: 0, completed: 1 },
      recent: [{ state: 'completed', added: 1 }],
    });
    const publish = (published: boolean) =>
      t.db.update(courses).set({ published }).where(eq(courses.id, who.courseId));
    await publish(false);
    expect((await summaryOf(userId)).reopened).toBe(0);
    await publish(true);
    await hideItem(t.db, added);
    expect((await summaryOf(userId)).reopened).toBe(0);
  });

  it('counts what is due in the coming days, and nothing late, done or further away', async () => {
    const me = await seedPerson(t.db, organisationId);
    const due = (text: string) => ({ dueAt: new Date(text) });
    await enrol(me, { title: 'Late', ...due('2027-01-15T11:59:59Z') });
    await enrol(me, { title: 'Now', ...due('2027-01-15T12:00:00Z') });
    await enrol(me, { title: 'Last day', ...due('2027-01-29T12:00:00Z') });
    await enrol(me, { title: 'Too far', ...due('2027-01-29T12:00:01Z') });
    await enrol(me, { title: 'No date' });
    await enrol(me, {
      title: 'Done',
      ...due('2027-01-20T00:00:00Z'),
      completedAt: at('2027-01-10'),
    });
    await enrol(me, { title: 'Away', ...due('2027-01-20T00:00:00Z'), removedAt: ASOF });
    await enrol(await seedPerson(t.db, organisationId), {
      title: 'Not mine',
      ...due('2027-01-20T00:00:00Z'),
    });
    expect((await summaryOf(me)).dueSoon).toBe(2);
  });

  it('is all zeros for someone with no courses', async () => {
    const summary = await summaryOf(await seedPerson(t.db, organisationId));
    expect(summary.courses).toEqual({
      total: 0,
      notStarted: 0,
      inProgress: 0,
      completed: 0,
      ended: 0,
    });
    expect(summary.dueSoon).toBe(0);
    expect(summary.timeSpentSeconds).toBe(0);
    expect(summary.months.map((month) => month.completed)).toEqual([0, 0, 0, 0, 0, 0]);
    expect(summary.recent).toEqual([]);
  });
});
