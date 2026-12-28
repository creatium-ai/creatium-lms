import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { seedCourse, stored, unnamed } from '../../../__tests__/course-seeds.js';
import { seedItem, seedModule } from '../../../__tests__/module-seeds.js';
import { openRealPostgres, type RealPostgres } from '../../../__tests__/real-postgres.js';
import { seedOrganisation, type TestDb } from '../../../__tests__/test-db.js';
import { partOf, whileChanging } from '../../../__tests__/while-changing.js';
import { type AuditActor } from '../../../audit.js';
import { type Database } from '../../../sign-in.js';
import { setPublished, updateCourse } from '../../authoring.js';
import { findCourseModules, saveCourseModules } from '../index.js';

// The in-process database has one connection. These need TEST_POSTGRES_URL, as CI sets it.
const url = process.env.TEST_POSTGRES_URL;
const EMPTY = { published: false, kind: null, contentUrl: null, completionRule: null };
const OTHER = {
  kind: 'link',
  contentUrl: 'https://example.test/other',
  completionRule: 'on_confirm',
} as const;

describe.skipIf(!url)(
  'a save and a publish that wait for each other, on real Postgres',
  { timeout: 120_000 },
  () => {
    let pg: RealPostgres;
    let db: TestDb;
    let actor: AuditActor;

    beforeAll(async () => {
      pg = await openRealPostgres(url ?? '', 'what_was_seen');
      db = pg.db as unknown as TestDb;
    });
    afterAll(() => pg.close());
    beforeEach(async () => {
      actor = unnamed(await seedOrganisation(db));
    });

    const publish = (on: Database, courseId: string, seen: number) =>
      setPublished(on, actor, courseId, true, seen);

    /** A draft with one lesson, as two people have it open. */
    async function open() {
      const { organisationId } = actor;
      const courseId = await seedCourse(db, organisationId, EMPTY);
      const { id: moduleId } = await seedModule(db, { organisationId, courseId });
      const itemId = await seedItem(db, { organisationId, courseId, id: moduleId }, 0);
      const items = [{ id: itemId, title: 'Renamed', description: null }];
      const save = (on: Database) =>
        saveCourseModules(on, actor, {
          courseId,
          revision: 0,
          modules: [{ id: moduleId, title: 'Module', items }],
          wasPublished: false,
        });
      const titles = async () =>
        (await findCourseModules(db, organisationId, courseId))?.modules.flatMap((module) =>
          module.items.map(({ title }) => title),
        );
      return { courseId, save, titles, before: await titles() };
    }

    it('a save that waited for a publish is refused, and learners get what was published', async () => {
      const { courseId, save, titles, before } = await open();

      const saved = await whileChanging(
        pg,
        (other) => publish(partOf(other), courseId, 0),
        () => save(db),
      );

      expect(saved).toEqual({ status: 'published_meanwhile' });
      expect((await stored.course(db, courseId)).published).toBe(true);
      expect(await titles()).toEqual(before);
    });

    it('a publish that waited for a save is refused, and the course stays a draft', async () => {
      const { courseId, save, titles } = await open();

      const published = await whileChanging(
        pg,
        (other) => save(partOf(other)),
        () => publish(db, courseId, 0),
      );

      expect(published).toEqual({ status: 'modules_changed' });
      expect((await stored.course(db, courseId)).published).toBe(false);
      expect(await titles()).toEqual(['Renamed']);
    });

    it('a publish of a course that is one part waits for its new content too', async () => {
      const courseId = await seedCourse(db, actor.organisationId, { published: false });

      const published = await whileChanging(
        pg,
        (other) => updateCourse(partOf(other), actor, courseId, { content: OTHER }),
        () => publish(db, courseId, 0),
      );

      expect(published).toEqual({ status: 'modules_changed' });
      expect((await stored.course(db, courseId)).published).toBe(false);
    });

    it('lets one of the two through when both are pressed at once', async () => {
      for (let round = 0; round < 20; round += 1) {
        const { courseId, save } = await open();
        const [saved, published] = await Promise.all([save(db), publish(db, courseId, 0)]);
        expect([
          ['saved', 'modules_changed'],
          ['published_meanwhile', 'updated'],
        ]).toContainEqual([saved.status, published.status]);
      }
    });
  },
);
