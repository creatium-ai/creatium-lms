import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { finishedAt, seedInModules } from '../../../__tests__/course-item-seeds.js';
import { seedCourse, stored, unnamed } from '../../../__tests__/course-seeds.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../../__tests__/test-db.js';
import * as schema from '../../../schema.js';
import { setPublished } from '../../authoring.js';
import { launchItem } from '../../items/launch.js';
import { confirmCompletion } from '../../progress.js';
import { findCourseModules, saveCourseModules, type SentModule } from '../index.js';

const { auditEvents } = schema;

let t: OpenTestDb;
let org: string;

beforeAll(async () => {
  t = await openTestDb();
  org = await seedOrganisation(t.db);
});

afterAll(async () => {
  await t.close();
});

const read = async (courseId: string) => (await findCourseModules(t.db, org, courseId))!;
const revisionOf = async (courseId: string) => (await read(courseId)).revision;
const publish = (courseId: string, seen?: number) =>
  setPublished(t.db, unnamed(org), courseId, true, seen);
const unpublish = (courseId: string) => setPublished(t.db, unnamed(org), courseId, false);
const recordsOf = (courseId: string) =>
  t.db
    .select({ action: auditEvents.action })
    .from(auditEvents)
    .where(eq(auditEvents.targetId, courseId));

/** A course of two lessons that someone is in the middle of: the first one is finished. */
async function halfway() {
  const who = await seedInModules(t.db, org, [{}, {}]);
  const launched = await launchItem(t.db, { ...who, itemId: who.items[0] });
  const attemptId = launched.status === 'launched' ? launched.attempt.id : '';
  await confirmCompletion(t.db, { ...who, attemptId });
  const kept = { id: who.items[0], title: 'Kept', description: null };
  const modules: SentModule[] = [{ id: who.module.id, title: 'Module', items: [kept] }];
  const save = async (wasPublished?: boolean) => {
    const revision = await revisionOf(who.courseId);
    return saveCourseModules(t.db, unnamed(org), {
      courseId: who.courseId,
      revision,
      modules,
      wasPublished,
    });
  };
  return { ...who, save };
}

describe('a save from a page that showed a draft', () => {
  it('is refused once the course is published, and changes nothing', async () => {
    const who = await halfway();
    const before = await read(who.courseId);

    expect(await who.save(false)).toEqual({ status: 'published_meanwhile' });

    expect(await read(who.courseId)).toEqual(before);
    expect(await finishedAt(t.db, who.id)).toBeNull();
    expect(await recordsOf(who.courseId)).toEqual([]);
  });

  it('goes in when it is sent again by someone who knows', async () => {
    const who = await halfway();
    await who.save(false);

    expect(await who.save(true)).toMatchObject({ status: 'saved', finished: 1 });
  });

  it.each([
    ['is still a draft', false],
    ['was published on the page, and is a draft now', true],
    ['is a draft, and nothing is said of it', undefined],
  ])('goes in while the course %s', async (_, wasPublished) => {
    const who = await halfway();
    await unpublish(who.courseId);

    expect(await who.save(wasPublished)).toMatchObject({ status: 'saved' });
  });

  it('goes in as before for a caller that says nothing', async () => {
    const who = await halfway();

    expect(await who.save()).toMatchObject({ status: 'saved', finished: 1 });
  });

  it('is told of changed lessons first', async () => {
    const { courseId } = await halfway();
    const saved = { courseId, revision: 7, modules: [], wasPublished: false };

    expect(await saveCourseModules(t.db, unnamed(org), saved)).toEqual({
      status: 'modules_changed',
    });
  });
});

describe('publishing what was seen', () => {
  async function draftInModules() {
    const { courseId, save } = await halfway();
    await unpublish(courseId);
    return { courseId, change: () => save() };
  }
  async function draftOfOnePart() {
    const courseId = await seedCourse(t.db, org, { published: false });
    const { courses } = schema;
    const change = () =>
      t.db.update(courses).set({ modulesRevision: 1 }).where(eq(courses.id, courseId));
    return { courseId, change };
  }

  describe.each([
    ['a course made of modules', draftInModules],
    ['a course that is one part', draftOfOnePart],
  ])('of %s', (_, draft) => {
    it('is refused when the lessons changed since, and leaves it a draft', async () => {
      const { courseId, change } = await draft();
      const seen = await revisionOf(courseId);
      await change();
      const records = await recordsOf(courseId);

      expect(await publish(courseId, seen)).toEqual({ status: 'modules_changed' });

      expect((await stored.course(t.db, courseId)).published).toBe(false);
      expect(await recordsOf(courseId)).toEqual(records);
    });

    it('goes through after another look, and again when its answer was lost', async () => {
      const { courseId, change } = await draft();
      await change();
      const seen = await revisionOf(courseId);

      for (const _press of ['first', 'again']) {
        expect(await publish(courseId, seen)).toMatchObject({
          status: 'updated',
          course: { published: true },
        });
      }
    });

    it('goes through for a caller that says nothing', async () => {
      const { courseId, change } = await draft();
      await change();

      expect(await publish(courseId)).toMatchObject({ status: 'updated' });
    });

    it('is refused when someone else changed it and published it', async () => {
      const { courseId, change } = await draft();
      const seen = await revisionOf(courseId);
      await change();
      await publish(courseId);

      expect(await publish(courseId, seen)).toEqual({ status: 'modules_changed' });
      expect((await stored.course(t.db, courseId)).published).toBe(true);
    });
  });
});
