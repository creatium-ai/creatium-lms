import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { seedCourse, stored, unnamed } from '../../__tests__/course-seeds.js';
import { openRealPostgres, type RealPostgres } from '../../__tests__/real-postgres.js';
import { seedOrganisation, type TestDb } from '../../__tests__/test-db.js';
import { partOf, whileChanging } from '../../__tests__/while-changing.js';
import { type AuditActor } from '../../audit.js';
import { type Database } from '../../sign-in.js';
import { setPublished, updateCourse } from '../authoring.js';

// The in-process database has one connection. These need TEST_POSTGRES_URL, as CI sets it.
const url = process.env.TEST_POSTGRES_URL;

describe.skipIf(!url)(
  'details that are saved while the course is published, on real Postgres',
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

    it('are refused when they waited for the publish', async () => {
      const saved = await whileChanging(
        pg,
        (other) => publish(partOf(other)),
        () => save(),
      );

      expect(saved).toEqual({ status: 'published_meanwhile' });
      expect(await stored.course(db, id)).toMatchObject({ published: true, title: 'Seen' });
    });

    it('go in when they waited for a publish and change nothing', async () => {
      const saved = await whileChanging(
        pg,
        (other) => publish(partOf(other)),
        () => save('Seen'),
      );

      expect(saved).toMatchObject({ status: 'updated', course: { published: true } });
    });
  },
);
