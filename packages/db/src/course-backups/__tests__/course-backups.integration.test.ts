import { eq, sql } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { seedCourseBackup } from '../../__tests__/course-backup-seeds.js';
import { seedCourse } from '../../__tests__/course-seeds.js';
import { auditAbout, seedActor } from '../../__tests__/people.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../__tests__/test-db.js';
import { RULES } from '../../company-policies/__tests__/seeds.js';
import { type PeopleActor } from '../../people/types.js';
import {
  courseBackupChecks,
  courseBackups,
  courseBackupSettings,
  courses,
  organisations,
} from '../../schema.js';
import {
  backupLeftovers,
  beginBackup,
  beginBackupRounds,
  checkBackupRoom,
  courseBackupStatus,
  deleteCourseBackup,
  endBackupTurn,
  findCourseBackup,
  forgetBackup,
  isSameBackup,
  keepBackup,
  listCourseBackups,
  saveCourseBackups,
  takeBackupTurn,
} from '../index.js';

let t: OpenTestDb;
let admin: PeopleActor;
let org: string;
let course: string;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());
afterEach(() => vi.unstubAllEnvs());
beforeEach(async () => {
  for (const table of [courseBackupSettings, courseBackupChecks, courseBackups]) {
    await t.db.delete(table);
  }
  org = await seedOrganisation(t.db);
  admin = await seedActor(t.db, org, 'it_admin');
  const createdAt = new Date(Date.now() - 60 * 24 * 60 * 60 * 1000);
  course = await seedCourse(t.db, org, { title: 'Fire safety', createdAt });
});

const save = (every: 'weekly' | 'monthly' | null, keep = 2, who = admin) =>
  saveCourseBackups(t.db, who, RULES, { every, keep });
const status = () => courseBackupStatus(t.db, org);
const filesOf = async (courseId: string) =>
  (await t.db.select().from(courseBackups).where(eq(courseBackups.courseId, courseId))).filter(
    ({ readyAt, replacedAt }) => readyAt !== null && replacedAt === null,
  );
/** One whole file of the course, whose bytes `letter` stands for. */
async function make(letter: string, courseId = course, byteSize = 10) {
  const started = await beginBackup(t.db, { courseId, organisationId: org }, 'Fire safety');
  const isKept = await keepBackup(t.db, started, { digest: letter.repeat(64), byteSize });
  return { ...started, isKept };
}
const isSame = (letter: string, courseId = course) =>
  isSameBackup(t.db, { courseId, organisationId: org }, letter.repeat(64));
async function turnNow() {
  const turn = await takeBackupTurn(t.db);
  if (!turn) {
    throw new Error('no course has its turn');
  }
  return turn;
}
const later = (interval: string) =>
  t.db
    .update(courseBackupSettings)
    .set({ roundAt: sql`${courseBackupSettings.roundAt} - ${interval}::interval` });

describe('the choice of a company', () => {
  it('is off until someone who may turns it on, and is on record once', async () => {
    expect(await status()).toEqual({
      settings: undefined,
      waiting: 0,
      notMade: { count: 0, first: [] },
    });
    const learner = await seedActor(t.db, org, 'learner');
    expect(await save('weekly', 2, learner)).toBe('not_allowed');
    expect((await status()).settings).toBeUndefined();
    await save('weekly');
    await save('weekly');
    expect(await status()).toMatchObject({ settings: { every: 'weekly', keep: 2 }, waiting: 1 });
    const recorded = await auditAbout(t.db, org);
    expect(recorded).toHaveLength(1);
    expect(recorded[0]).toMatchObject({
      action: 'course_backups.changed',
      details: { courseFiles: 'weekly', filesKept: '2' },
    });
  });

  it('can change without a new round, and turning it off keeps the files', async () => {
    await save('weekly');
    await make('a');
    await endBackupTurn(t.db, await turnNow(), 'made');
    await save('monthly', 3);
    expect(await status()).toMatchObject({ settings: { every: 'monthly', keep: 3 }, waiting: 0 });
    await save(null);
    expect((await status()).settings).toBeUndefined();
    expect(await filesOf(course)).toHaveLength(1);
  });
});

/** As deleting does: a deleted course is always a draft. */
const markDeleted = (id: string) =>
  t.db.update(courses).set({ published: false, deletedAt: new Date() }).where(eq(courses.id, id));

describe('whose turn it is', () => {
  it('is each course once a round, of open companies that turned it on', async () => {
    const [other, closed] = [await seedOrganisation(t.db), await seedOrganisation(t.db)];
    await seedCourse(t.db, other);
    await seedCourse(t.db, closed);
    const deleted = await seedCourse(t.db, org);
    await markDeleted(deleted);
    await save('weekly');
    await t.db
      .insert(courseBackupSettings)
      .values({ organisationId: closed, every: 'weekly', keep: 1 });
    await t.db
      .update(organisations)
      .set({ closedAt: new Date() })
      .where(eq(organisations.id, closed));
    const turn = await turnNow();
    expect(turn).toEqual({ courseId: course, organisationId: org });
    expect(await takeBackupTurn(t.db)).toBeUndefined();
    await endBackupTurn(t.db, turn, 'made');
    await beginBackupRounds(t.db);
    expect(await takeBackupTurn(t.db)).toBeUndefined();
    await later('8 days');
    await t.db.update(courseBackupChecks).set({ checkedAt: sql`now() - interval '7 days'` });
    await beginBackupRounds(t.db);
    expect(await takeBackupTurn(t.db)).toEqual(turn);
  });

  it('comes a month later for a monthly file', async () => {
    await save('monthly');
    await endBackupTurn(t.db, await turnNow(), 'made');
    await later('8 days');
    await t.db.update(courseBackupChecks).set({ checkedAt: sql`now() - interval '8 days'` });
    await beginBackupRounds(t.db);
    expect((await status()).settings?.nextAt.getTime()).toBeGreaterThan(Date.now());
    expect(await status()).toMatchObject({ waiting: 0 });
    await later('30 days');
    await beginBackupRounds(t.db);
    expect(await status()).toMatchObject({ waiting: 1 });
  });

  it('comes again after some hours when it failed, and not for one that is too large', async () => {
    await save('weekly');
    const turn = await turnNow();
    await later('1 day');
    await endBackupTurn(t.db, turn, 'failed');
    expect(await takeBackupTurn(t.db)).toBeUndefined();
    const notMade = { count: 1, first: [{ id: course, title: 'Fire safety', why: 'failed' }] };
    expect(await status()).toMatchObject({ waiting: 0, notMade });
    const hoursAgo = { checkedAt: sql`now() - interval '7 hours'` };
    await t.db.update(courseBackupChecks).set({ ...hoursAgo, outcome: 'too_large' });
    expect(await takeBackupTurn(t.db)).toBeUndefined();
    await t.db.update(courseBackupChecks).set({ ...hoursAgo, outcome: 'failed' });
    expect(await takeBackupTurn(t.db)).toEqual(turn);
  });
});

describe('the files that stay', () => {
  it('are the newest of each course, and the oldest automatic one goes', async () => {
    const second = await seedCourse(t.db, org);
    const other = await seedOrganisation(t.db);
    const elsewhere = await seedCourseBackup(t.db, { organisationId: other, courseId: course });
    await save('weekly', 2);
    const [first, , third] = [await make('a'), await make('b', second), await make('c')];
    expect(await backupLeftovers(t.db)).toEqual([]);
    const fourth = await make('d');
    expect((await backupLeftovers(t.db)).map(({ id }) => id)).toEqual([first.id]);
    const kept = (await filesOf(course)).filter(({ organisationId }) => organisationId === org);
    expect(kept.map(({ id }) => id).sort()).toEqual([third.id, fourth.id].sort());
    expect(await filesOf(second)).toHaveLength(1);
    expect(await findCourseBackup(t.db, other, elsewhere)).toBeDefined();
    expect(await findCourseBackup(t.db, org, elsewhere)).toBeUndefined();
    expect(await findCourseBackup(t.db, org, first.id)).toBeUndefined();
  });

  it('tell whether the course changed since the newest one', async () => {
    await save('weekly', 2);
    expect(await isSame('a')).toBe(false);
    await make('a');
    expect(await isSame('a')).toBe(true);
    await make('b');
    expect(await isSame('a')).toBe(false);
  });

  it('do not fit in a full company, and then none is replaced', async () => {
    await save('weekly', 1);
    const { id } = await make('a', course, 1024 ** 2);
    vi.stubEnv('COMPANY_MAX_STORAGE_MB', '1');
    await expect(make('b', course, 2 * 1024 ** 2)).rejects.toMatchObject({ kind: 'storage' });
    expect((await filesOf(course)).map((file) => file.id)).toEqual([id]);
    // The one it replaces makes the room, also before the new one is made.
    await checkBackupRoom(t.db, { courseId: course, organisationId: org });
    const other = await seedCourse(t.db, org);
    await expect(
      checkBackupRoom(t.db, { courseId: other, organisationId: org }),
    ).rejects.toMatchObject({ kind: 'storage' });
    expect((await make('c', course, 700 * 1024)).isKept).toBe(true);
  });

  it('go one by one when an admin deletes them, on record', async () => {
    const other = await seedOrganisation(t.db);
    const elsewhere = await seedCourseBackup(t.db, { organisationId: other });
    await save('weekly', 2);
    const [first, second] = [await make('a'), await make('b')];
    const remove = (id: string, who = admin) => deleteCourseBackup(t.db, who, RULES, id);
    expect(await remove(first.id, await seedActor(t.db, org, 'learner'))).toBe('not_allowed');
    expect(await remove(elsewhere)).toBe('not_found');
    expect(await remove(first.id)).toBe('deleted');
    expect(await remove(first.id)).toBe('not_found');
    expect((await filesOf(course)).map(({ id }) => id)).toEqual([second.id]);
    expect((await backupLeftovers(t.db)).map(({ id }) => id)).toEqual([first.id]);
    expect(await auditAbout(t.db, course)).toMatchObject([
      { action: 'course.backup_deleted', details: { name: 'Fire safety' } },
    ]);
  });

  it('say when their course is gone for good, and not while it can be restored', async () => {
    const list = async () =>
      (await listCourseBackups(t.db, { organisationId: org, limit: 9 })).items[0].courseGone;
    await seedCourseBackup(t.db, { organisationId: org, courseId: course });
    expect(await list()).toBe(false);
    await markDeleted(course);
    expect(await list()).toBe(false);
    await t.db.delete(courses).where(eq(courses.id, course));
    expect(await list()).toBe(true);
  });

  it('get no new one once it is turned off', async () => {
    await save('weekly', 1);
    await make('a');
    await save(null);
    expect((await make('b')).isKept).toBe(false);
    expect(await filesOf(course)).toHaveLength(1);
  });

  it('are never forgotten, and what was not finished is cleaned up a day later', async () => {
    await save('weekly', 1);
    const kept = await make('a');
    await forgetBackup(t.db, kept);
    expect(await filesOf(course)).toHaveLength(1);
    const started = await beginBackup(t.db, { courseId: course, organisationId: org }, 'Late');
    expect(await backupLeftovers(t.db)).toEqual([]);
    await t.db
      .update(courseBackups)
      .set({ createdAt: sql`now() - interval '2 days'` })
      .where(eq(courseBackups.id, started.id));
    expect((await backupLeftovers(t.db)).map(({ id }) => id)).toEqual([started.id]);
    await forgetBackup(t.db, started);
    expect(await backupLeftovers(t.db)).toEqual([]);
  });
});

it('lists the files of one company, the newest first, by the name of the course', async () => {
  const day = (at: number) => new Date(Date.UTC(2026, 0, at));
  const file = (title: string, at: number, organisationId = org) =>
    seedCourseBackup(t.db, { organisationId, title, createdAt: day(at) });
  const ids = [await file('First aid', 1), await file('Fire', 2), await file('Ice', 3)];
  await file('Fire', 4, await seedOrganisation(t.db));
  await seedCourseBackup(t.db, { organisationId: org, title: 'Fire', readyAt: null });
  const list = async (more: object = {}) =>
    listCourseBackups(t.db, { organisationId: org, limit: 2, ...more });
  const page = await list();
  expect(page.items.map(({ id }) => id)).toEqual([ids[2], ids[1]]);
  const rest = await list({ after: page.next ?? undefined });
  expect(rest.items.map(({ id }) => id)).toEqual([ids[0]]);
  expect(rest.next).toBeNull();
  expect((await list({ search: 'FIR' })).items.map(({ title }) => title)).toEqual([
    'Fire',
    'First aid',
  ]);
});
