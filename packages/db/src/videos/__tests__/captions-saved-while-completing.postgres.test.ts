import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedCourse } from '../../__tests__/course-seeds.js';
import { seedItem, seedModule } from '../../__tests__/module-seeds.js';
import { openRealPostgres, type RealPostgres } from '../../__tests__/real-postgres.js';
import { seedOrganisation, seedPerson, type TestDb } from '../../__tests__/test-db.js';
import { fileItem, PART, READY, seedVideo } from '../../__tests__/video-seeds.js';
import { whileChanging, within } from '../../__tests__/while-changing.js';
import { type AuditActor } from '../../audit.js';
import * as schema from '../../schema.js';
import { type Database } from '../../sign-in.js';
import { attachVideo } from '../attach.js';
import { saveCaptions } from '../captions.js';
import { claimCompletion, startVideoUpload } from '../uploads.js';

const { courseItems, videoCaptions } = schema;

// The in-process database has one connection. These need TEST_POSTGRES_URL, as CI sets it.
const url = process.env.TEST_POSTGRES_URL;
const ROUNDS = 20;
const PROBED = { contentType: 'video/mp4', codecs: 'avc1.64001f', durationSeconds: 60 } as const;
const LIMITS = { maxBytes: 100, partSize: PART, openPerCourse: 3, openPerOrganisation: 1000 };
const EMPTY = { published: false, kind: null, contentUrl: null, completionRule: null } as const;
const VTT = 'WEBVTT\n';

interface Lesson {
  itemId: string;
  /** The video it plays. */
  oldId: string;
  /** The one that comes in its place. */
  newId: string;
}

describe.skipIf(!url)(
  'captions that are saved at the moment their video is replaced, on real Postgres',
  { timeout: 120_000 },
  () => {
    let pg: RealPostgres;
    let db: TestDb;
    let actor: AuditActor;

    beforeAll(async () => {
      pg = await openRealPostgres(url ?? '', 'captions_saved_while_completing');
      db = pg.db as unknown as TestDb;
      const organisationId = await seedOrganisation(db);
      actor = { organisationId, id: await seedPerson(db, organisationId), requestId: null };
    });
    afterAll(() => pg.close());

    async function uploadFor(courseId: string, itemId: string): Promise<string> {
      const upload = { courseId, target: { itemId }, fileName: 'a.mp4', byteSize: 10 };
      const started = await startVideoUpload(db, actor, upload, LIMITS);
      if (started.status !== 'started') {
        throw new Error(started.status);
      }
      await claimCompletion(db, actor.organisationId, started.video.id);
      return started.video.id;
    }
    async function lessonWith(oldId?: string): Promise<Lesson> {
      const { organisationId } = actor;
      const courseId = await seedCourse(db, organisationId, EMPTY);
      const module = await seedModule(db, { organisationId, courseId });
      const played = oldId ?? (await seedVideo(db, organisationId, courseId, READY)).id;
      const itemId = await seedItem(db, module, 0, fileItem(played));
      return { itemId, oldId: played, newId: await uploadFor(courseId, itemId) };
    }
    const save = ({ oldId: videoId }: Lesson, on: Database = db) =>
      saveCaptions(on, actor, { videoId, language: 'en', vtt: VTT }, 10);
    const attach = async ({ newId }: Lesson, on: Database = db) =>
      (await attachVideo(on, actor, newId, PROBED)).status;
    const playedBy = async ({ itemId }: Lesson) =>
      (await db.select().from(courseItems).where(eq(courseItems.id, itemId)))[0].videoId;
    const captionsOf = (videoId: string) =>
      db.$count(videoCaptions, eq(videoCaptions.videoId, videoId));

    it('stay with their video when they were saved first and the new one had to wait', async () => {
      const lesson = await lessonWith();
      const answer = await whileChanging(
        pg,
        (other) => save(lesson, within(other)),
        () => attach(lesson),
      );
      expect(answer).toBe('item_changed');
      expect(await playedBy(lesson)).toBe(lesson.oldId);
      expect(await captionsOf(lesson.oldId)).toBe(1);
    });

    it('wait for the new video when that was first', async () => {
      const lesson = await lessonWith();
      let isSaved = false;
      await whileChanging(
        pg,
        (other) => attach(lesson, within(other)),
        () => save(lesson).then(() => (isSaved = true)),
        () => Promise.resolve(expect(isSaved).toBe(false)),
      );
      expect(await playedBy(lesson)).toBe(lesson.newId);
    });

    it('stay when the last two lessons with their video get another at once', async () => {
      const first = await lessonWith();
      const second = await lessonWith(first.oldId);
      await save(first);
      const answer = await whileChanging(
        pg,
        (other) => attach(first, within(other)),
        () => attach(second),
      );
      expect(answer).toBe('item_changed');
      expect(await playedBy(second)).toBe(first.oldId);
    });

    it('are never lost by a new video, in whatever order they come', async () => {
      const all = await Promise.all(Array.from({ length: ROUNDS }, () => lessonWith()));
      const answers = await Promise.all(
        all.map((lesson) => Promise.all([attach(lesson), save(lesson)])),
      );
      for (const [at, [attached, saved]] of answers.entries()) {
        expect(saved).toBe('saved');
        const { oldId, newId } = all[at];
        expect(['attached', 'item_changed']).toContain(attached);
        expect(await playedBy(all[at])).toBe(attached === 'attached' ? newId : oldId);
      }
    });
  },
);
