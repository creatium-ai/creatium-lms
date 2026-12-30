import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { LINK_CONTENT, seedCourse } from '../../__tests__/course-seeds.js';
import { openRealPostgres, type RealPostgres } from '../../__tests__/real-postgres.js';
import { seedOrganisation, seedPerson, type TestDb } from '../../__tests__/test-db.js';
import { seedVideo } from '../../__tests__/video-seeds.js';
import { partOf, whileChanging } from '../../__tests__/while-changing.js';
import { type AuditActor } from '../../audit.js';
import { setPublished } from '../../courses/authoring.js';
import { courses } from '../../schema.js';
import { attachVideo } from '../attach.js';

// The in-process database has one connection. These need TEST_POSTGRES_URL, as CI sets it.
const url = process.env.TEST_POSTGRES_URL;
const PROBED = { contentType: 'video/mp4', codecs: 'avc1.64001f', durationSeconds: 60 } as const;

describe.skipIf(!url)(
  'a video that waits for someone who publishes its course, on real Postgres',
  { timeout: 120_000 },
  () => {
    let pg: RealPostgres;
    let db: TestDb;
    let actor: AuditActor;

    beforeAll(async () => {
      pg = await openRealPostgres(url ?? '', 'attach_seen');
      db = pg.db as unknown as TestDb;
      const organisationId = await seedOrganisation(db);
      actor = { organisationId, id: await seedPerson(db, organisationId), requestId: null };
    });
    afterAll(() => pg.close());

    it('does not go live when the page showed a draft', async () => {
      const { organisationId } = actor;
      const id = await seedCourse(db, organisationId, { ...LINK_CONTENT, published: false });
      const video = await seedVideo(db, organisationId, id, { state: 'completing' });

      const result = await whileChanging(
        pg,
        (other) => setPublished(partOf(other), actor, id, true),
        () => attachVideo(db, actor, video.id, PROBED, { wasPublished: false }),
      );

      expect(result).toEqual({ status: 'published_meanwhile' });
      const [course] = await db.select().from(courses).where(eq(courses.id, id));
      expect(course).toMatchObject({ ...LINK_CONTENT, published: true, videoId: null });
    });
  },
);
