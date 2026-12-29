import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { LINK_CONTENT, seedCourse } from '../../__tests__/course-seeds.js';
import { openRealPostgres, type RealPostgres } from '../../__tests__/real-postgres.js';
import { seedOrganisation, seedPerson, type TestDb } from '../../__tests__/test-db.js';
import { seedVideo } from '../../__tests__/video-seeds.js';
import { whileChanging } from '../../__tests__/while-changing.js';
import { type AuditActor, type Transaction } from '../../audit.js';
import { changeCourse, updateCourse } from '../../courses/authoring.js';
import * as schema from '../../schema.js';
import { attachVideo } from '../attach.js';

const { courses, videos } = schema;

// The in-process database has one connection. These need TEST_POSTGRES_URL, as CI sets it.
const url = process.env.TEST_POSTGRES_URL;
const ROUNDS = 20;
const PROBED = { contentType: 'video/mp4', codecs: 'avc1.64001f', durationSeconds: 60 } as const;
const NEW_LINK = { ...LINK_CONTENT, contentUrl: 'https://example.test/new' };

describe.skipIf(!url)(
  'a link that is saved at the moment a video is completed, on real Postgres',
  { timeout: 120_000 },
  () => {
    let pg: RealPostgres;
    let db: TestDb;
    let actor: AuditActor;

    beforeAll(async () => {
      pg = await openRealPostgres(url ?? '', 'changed_while_completing');
      db = pg.db as unknown as TestDb;
      const organisationId = await seedOrganisation(db);
      actor = { organisationId, id: await seedPerson(db, organisationId), requestId: null };
    });
    afterAll(() => pg.close());

    async function completing() {
      const { organisationId } = actor;
      const courseId = await seedCourse(db, organisationId, { ...LINK_CONTENT, published: false });
      const video = await seedVideo(db, organisationId, courseId, { state: 'completing' });
      return { courseId, videoId: video.id };
    }
    const attach = async (videoId: string) =>
      (await attachVideo(db, actor, videoId, PROBED)).status;
    const courseRow = async (id: string) =>
      (await db.select().from(courses).where(eq(courses.id, id)))[0];
    const LINKED = { kind: 'link', contentUrl: NEW_LINK.contentUrl, videoId: null };

    it('stays when it was there first and the video had to wait for it', async () => {
      const { courseId, videoId } = await completing();
      const saveLink = (other: TestDb) =>
        changeCourse(
          other as unknown as Transaction,
          actor.organisationId,
          courseId,
          { content: NEW_LINK },
          actor,
        );
      expect(await whileChanging(pg, saveLink, () => attach(videoId))).toBe('not_completing');
      expect(await courseRow(courseId)).toMatchObject(LINKED);
      const [video] = await db.select().from(videos).where(eq(videos.id, videoId));
      expect(video.state).toBe('deleting');
    });

    it('stays in whatever order they come, and neither waits for the other forever', async () => {
      const all = await Promise.all(Array.from({ length: ROUNDS }, completing));
      const outcomes = await Promise.all(
        all.map(({ courseId, videoId }) =>
          Promise.all([
            attach(videoId),
            updateCourse(db, actor, courseId, { content: NEW_LINK }).then(({ status }) => status),
          ]),
        ),
      );
      for (const [attached, saved] of outcomes) {
        expect(saved).toBe('updated');
        expect(['attached', 'not_completing']).toContain(attached);
      }
      const rows = await Promise.all(all.map(({ courseId }) => courseRow(courseId)));
      rows.forEach((row) => expect(row).toMatchObject(LINKED));
    });
  },
);
