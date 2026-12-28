import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { seedCourse, unnamed } from '../../__tests__/course-seeds.js';
import { openRealPostgres, type RealPostgres } from '../../__tests__/real-postgres.js';
import { seedOrganisation, type TestDb } from '../../__tests__/test-db.js';
import { partOf, whileChanging } from '../../__tests__/while-changing.js';
import { type AuditActor } from '../../audit.js';
import { findCourse, setPublished } from '../authoring.js';
import { deleteCourse } from '../delete.js';

// The in-process database has one connection. These need TEST_POSTGRES_URL, as CI sets it.
const url = process.env.TEST_POSTGRES_URL;

describe.skipIf(!url)(
  'a deletion that waits for someone who publishes the course, on real Postgres',
  { timeout: 120_000 },
  () => {
    let pg: RealPostgres;
    let db: TestDb;
    let actor: AuditActor;

    beforeAll(async () => {
      pg = await openRealPostgres(url ?? '', 'delete_seen');
      db = pg.db as unknown as TestDb;
    });
    afterAll(() => pg.close());
    beforeEach(async () => {
      actor = unnamed(await seedOrganisation(db));
    });

    it('leaves the course alone', async () => {
      const id = await seedCourse(db, actor.organisationId, { published: false });

      const result = await whileChanging(
        pg,
        (other) => setPublished(partOf(other), actor, id, true),
        () => deleteCourse(db, actor, id, { wasPublished: false }),
      );

      expect(result).toBe('published_meanwhile');
      expect(await findCourse(db, actor.organisationId, id)).toMatchObject({ published: true });
    });
  },
);
