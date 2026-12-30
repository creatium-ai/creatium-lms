import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { seedCourse, stored, unnamed } from '../../__tests__/course-seeds.js';
import { openRealPostgres, type RealPostgres } from '../../__tests__/real-postgres.js';
import { seedOrganisation, type TestDb } from '../../__tests__/test-db.js';
import { partOf, whileChanging } from '../../__tests__/while-changing.js';
import { type AuditActor } from '../../audit.js';
import { updateCourse } from '../authoring.js';
import { findCoursePicture, saveCoursePicture } from '../cover.js';

// The in-process database has one connection. These need TEST_POSTGRES_URL, as CI sets it.
const url = process.env.TEST_POSTGRES_URL;
const THEIRS = { contentType: 'image/png', bytes: Buffer.from('theirs') } as const;

describe.skipIf(!url)(
  'a change that waits for one of someone else, on real Postgres',
  { timeout: 120_000 },
  () => {
    let pg: RealPostgres;
    let db: TestDb;
    let actor: AuditActor;

    beforeAll(async () => {
      pg = await openRealPostgres(url ?? '', 'cover_seen');
      db = pg.db as unknown as TestDb;
    });
    afterAll(() => pg.close());
    beforeEach(async () => {
      actor = unnamed(await seedOrganisation(db));
    });

    it('a photo is refused after an upload, whose file stays', async () => {
      const id = await seedCourse(db, actor.organisationId);

      const result = await whileChanging(
        pg,
        (other) => saveCoursePicture(partOf(other), actor, id, THEIRS),
        () => updateCourse(db, actor, id, { coverPhoto: 'desk-forest' }, { coverVersion: null }),
      );

      expect(result).toEqual({ status: 'changed_meanwhile', fields: ['coverVersion'] });
      const picture = await findCoursePicture(db, actor.organisationId, id);
      expect(picture?.bytes.toString()).toBe('theirs');
    });

    it('checks a competing upload after acquiring the course lock', async () => {
      const id = await seedCourse(db, actor.organisationId);
      const mine = { ...THEIRS, bytes: Buffer.from('mine') };
      const result = await whileChanging(
        pg,
        (other) => saveCoursePicture(partOf(other), actor, id, THEIRS, { coverVersion: null }),
        () => saveCoursePicture(db, actor, id, mine, { coverVersion: null }),
      );
      expect(result).toEqual({ status: 'changed_meanwhile', fields: ['coverVersion'] });
      expect((await findCoursePicture(db, actor.organisationId, id))?.bytes.toString()).toBe(
        'theirs',
      );
    });

    it('a category is refused after another one', async () => {
      const id = await seedCourse(db, actor.organisationId, { category: null });
      const file = (category: string) => (on: typeof db) =>
        updateCourse(on, actor, id, { category }, { category: null });

      const result = await whileChanging(
        pg,
        (other) => file('Sales')(partOf(other)),
        () => file('Safety')(db),
      );

      expect(result).toEqual({ status: 'changed_meanwhile', fields: ['category'] });
      expect((await stored.course(db, id)).category).toBe('Sales');
    });
  },
);
