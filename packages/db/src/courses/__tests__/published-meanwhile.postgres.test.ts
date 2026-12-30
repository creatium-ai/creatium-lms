import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { seedCourse, stored, unnamed } from '../../__tests__/course-seeds.js';
import { openRealPostgres, type RealPostgres } from '../../__tests__/real-postgres.js';
import { seedOrganisation, type TestDb } from '../../__tests__/test-db.js';
import { partOf, untilWaiting, whileChanging } from '../../__tests__/while-changing.js';
import { type AuditActor } from '../../audit.js';
import { type Database } from '../../sign-in.js';
import { setPublished, updateCourse } from '../authoring.js';
import { findCoursePicture, saveCoursePicture } from '../cover.js';

// The in-process database has one connection. These need TEST_POSTGRES_URL, as CI sets it.
const url = process.env.TEST_POSTGRES_URL;

describe.skipIf(!url)(
  'what is saved while the course is published, on real Postgres',
  { timeout: 120_000 },
  () => {
    let pg: RealPostgres;
    let db: TestDb;
    let actor: AuditActor;
    let id: string;

    beforeAll(async () => {
      pg = await openRealPostgres(url ?? '', 'published_meanwhile');
      db = pg.db as unknown as TestDb;
    });
    afterAll(() => pg.close());
    beforeEach(async () => {
      actor = unnamed(await seedOrganisation(db));
      id = await seedCourse(db, actor.organisationId, { published: false, title: 'Seen' });
    });

    const publish = (on: Database) => setPublished(on, actor, id, true);
    const save = (title = 'Unseen') =>
      updateCourse(db, actor, id, { title }, { wasPublished: false });

    it('refuses details that waited for the publish', async () => {
      const saved = await whileChanging(
        pg,
        (other) => publish(partOf(other)),
        () => save(),
      );

      expect(saved).toEqual({ status: 'published_meanwhile' });
      expect(await stored.course(db, id)).toMatchObject({ published: true, title: 'Seen' });
    });

    it('takes details that waited for a publish and change nothing', async () => {
      const saved = await whileChanging(
        pg,
        (other) => publish(partOf(other)),
        () => save('Seen'),
      );

      expect(saved).toMatchObject({ status: 'updated', course: { published: true } });
    });

    it('refuses a picture that waited for the publish', async () => {
      const picture = { contentType: 'image/png', bytes: Buffer.from('x') } as const;
      const saved = await whileChanging(
        pg,
        (other) => publish(partOf(other)),
        () =>
          saveCoursePicture(db, actor, id, picture, { coverVersion: null, wasPublished: false }),
        () => untilWaiting(pg, 1),
      );

      expect(saved).toEqual({ status: 'published_meanwhile' });
      expect(await stored.course(db, id)).toMatchObject({ published: true, coverVersion: null });
      expect(await findCoursePicture(db, actor.organisationId, id)).toBeUndefined();
    });
  },
);
