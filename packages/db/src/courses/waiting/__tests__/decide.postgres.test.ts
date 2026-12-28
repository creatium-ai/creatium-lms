import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { LINK_CONTENT } from '../../../__tests__/course-seeds.js';
import { openRealPostgres, type RealPostgres } from '../../../__tests__/real-postgres.js';
import { type TestDb } from '../../../__tests__/test-db.js';
import { partOf, whileChanging } from '../../../__tests__/while-changing.js';
import { type Transaction } from '../../../audit.js';
import { auditEvents, courses } from '../../../schema.js';
import { setPublished } from '../../authoring.js';
import { saveCourseModules } from '../../modules/save.js';
import {
  applyWaitingChange,
  discardWaitingChange,
  findWaitingChange,
  keepWaitingChange,
  type WaitingChangeKey,
} from '../index.js';
import { aNewModule, type LiveCourse, seedLiveCourse } from './seeds.js';

// The in-process database has one connection. These need TEST_POSTGRES_URL, as CI sets it.
const url = process.env.TEST_POSTGRES_URL;

describe.skipIf(!url)('two decisions at once, on real Postgres', { timeout: 120_000 }, () => {
  let pg: RealPostgres;
  let db: TestDb;
  let live: LiveCourse;
  let key: WaitingChangeKey;

  beforeAll(async () => {
    pg = await openRealPostgres(url ?? '', 'waiting_changes');
    db = pg.db as unknown as TestDb;
  });
  afterAll(() => pg.close());
  beforeEach(async () => {
    live = await seedLiveCourse(db);
    const kept = await keepWaitingChange(db, live.asker, aNewModule(live.courseId));
    const { organisationId } = live.person;
    key = { organisationId, courseId: live.courseId, id: 'id' in kept ? kept.id : '' };
  });

  /** The save the editor makes, so that it is refused and waits as that one does. */
  const carryOut = async (tx: Transaction) => {
    const { courseId } = live;
    const lesson = { title: 'Know the exits', description: null, content: LINK_CONTENT };
    const saved = { courseId, revision: 0, modules: [{ title: 'Exits', items: [lesson] }] };
    const result = await saveCourseModules(tx as unknown as TestDb, live.person, saved);
    if (result.status !== 'saved') {
      throw new Error(result.status);
    }
  };
  const apply = (on: TestDb) => applyWaitingChange(on, live.person, key, carryOut);
  const discard = (on: TestDb) => discardWaitingChange(on, live.person, key);
  const revision = async () => {
    const [course] = await db.select().from(courses).where(eq(courses.id, live.courseId));
    return course.modulesRevision;
  };
  const decisions = async () => {
    const rows = await db
      .select({ action: auditEvents.action })
      .from(auditEvents)
      .where(eq(auditEvents.targetId, live.courseId));
    return rows.map(({ action }) => action).filter((action) => /applied|discarded/.test(action));
  };

  it('Apply after Apply changes the course once, and both hear that it is applied', async () => {
    const second = await whileChanging(
      pg,
      (other) => apply(partOf(other)),
      () => apply(db),
    );

    expect(second).toEqual({ status: 'applied' });
    expect(await revision()).toBe(1);
    expect(await decisions()).toEqual(['course.change_applied']);
  });

  it('Discard after Apply hears that it is applied', async () => {
    const second = await whileChanging(
      pg,
      (other) => apply(partOf(other)),
      () => discard(db),
    );

    expect(second).toEqual({ status: 'applied' });
    expect(await revision()).toBe(1);
    expect(await decisions()).toEqual(['course.change_applied']);
  });

  it('Apply after Discard hears that it is discarded, and the course stays as it was', async () => {
    const second = await whileChanging(
      pg,
      (other) => discard(partOf(other)),
      () => apply(db),
    );

    expect(second).toEqual({ status: 'discarded' });
    expect(await revision()).toBe(0);
    expect(await decisions()).toEqual(['course.change_discarded']);
  });

  it('five at once end in one decision', async () => {
    const all = await Promise.all([apply(db), discard(db), apply(db), discard(db), apply(db)]);

    const [first] = await decisions();
    expect(await decisions()).toEqual([first]);
    expect(new Set(all.map(({ status }) => `course.change_${status}`))).toEqual(new Set([first]));
    expect(await revision()).toBe(first === 'course.change_applied' ? 1 : 0);
  });

  it('two assistants asking at once leave one change waiting', async () => {
    await discard(db);
    const other = { ...live.person, via: 'chatgpt' as const };
    const [one, two] = await Promise.all([
      keepWaitingChange(db, live.asker, aNewModule(live.courseId)),
      keepWaitingChange(db, other, aNewModule(live.courseId)),
    ]);
    expect([one.status, two.status].sort()).toEqual(['another_waits', 'waits']);
  });

  it('a change asked for while the course is unpublished does not wait', async () => {
    await discard(db);
    const kept = await whileChanging(
      pg,
      (other) => setPublished(partOf(other), live.person, live.courseId, false),
      () => keepWaitingChange(db, live.asker, aNewModule(live.courseId)),
    );
    expect(kept).toEqual({ status: 'not_published' });
  });

  it('a save in the editor just before Apply refuses it, and the change still waits', async () => {
    const saved = whileChanging(
      pg,
      (other) => carryOut(partOf(other) as unknown as Transaction),
      () => apply(db),
    );
    await expect(saved).rejects.toThrow('modules_changed');
    expect(await findWaitingChange(db, key)).toMatchObject({ state: 'waiting' });
    expect(await revision()).toBe(1);
  });
});
