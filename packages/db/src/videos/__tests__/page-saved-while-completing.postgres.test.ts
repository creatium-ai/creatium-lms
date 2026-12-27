import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedCourse } from '../../__tests__/course-seeds.js';
import { seedItem, seedModule } from '../../__tests__/module-seeds.js';
import { PAGE_ITEM, pageDoc, seedPage } from '../../__tests__/page-seeds.js';
import { openRealPostgres, type RealPostgres } from '../../__tests__/real-postgres.js';
import { seedOrganisation, seedPerson, type TestDb } from '../../__tests__/test-db.js';
import { PART } from '../../__tests__/video-seeds.js';
import { whileChanging } from '../../__tests__/while-changing.js';
import { type AuditActor } from '../../audit.js';
import { savePage } from '../../lesson-pages/change.js';
import * as schema from '../../schema.js';
import { type Database } from '../../sign-in.js';
import { attachVideo } from '../attach.js';
import { claimCompletion, startVideoUpload } from '../uploads.js';

const { courseItems, lessonPages } = schema;

// The in-process database has one connection. These need TEST_POSTGRES_URL, as CI sets it.
const url = process.env.TEST_POSTGRES_URL;
const ROUNDS = 20;
const PROBED = { contentType: 'video/mp4', codecs: 'avc1.64001f', durationSeconds: 60 } as const;
const LIMITS = { maxBytes: 100, partSize: PART, openPerCourse: 3, openPerOrganisation: 1000 };
const EMPTY = { published: false, kind: null, contentUrl: null, completionRule: null } as const;
const NEW_TEXT = pageDoc('What a colleague wrote since');

interface Lesson {
  itemId: string;
  pageId: string;
  videoId: string;
}

/** What has a transaction of its own, as part of the one that is open. */
const within = (open: TestDb): Database =>
  Object.assign(Object.create(open) as Database, {
    transaction: (run: (tx: TestDb) => unknown) => run(open),
  });

describe.skipIf(!url)(
  'a page that is saved at the moment a video in its place is completed, on real Postgres',
  { timeout: 120_000 },
  () => {
    let pg: RealPostgres;
    let db: TestDb;
    let actor: AuditActor;

    beforeAll(async () => {
      pg = await openRealPostgres(url ?? '', 'page_saved_while_completing');
      db = pg.db as unknown as TestDb;
      const organisationId = await seedOrganisation(db);
      actor = { organisationId, id: await seedPerson(db, organisationId), requestId: null };
    });
    afterAll(() => pg.close());

    async function completing(): Promise<Lesson> {
      const { organisationId } = actor;
      const courseId = await seedCourse(db, organisationId, EMPTY);
      const module = await seedModule(db, { organisationId, courseId });
      const { pageId } = await seedPage(db, organisationId);
      const itemId = await seedItem(db, module, 0, { ...PAGE_ITEM, pageId });
      const upload = { courseId, target: { itemId }, fileName: 'a.mp4', byteSize: 10 };
      const started = await startVideoUpload(db, actor, upload, LIMITS);
      if (started.status !== 'started') {
        throw new Error(started.status);
      }
      await claimCompletion(db, organisationId, started.video.id);
      return { itemId, pageId, videoId: started.video.id };
    }
    const save = async ({ pageId: id }: Lesson, on: Database = db) => {
      const page = { doc: NEW_TEXT, pictureIds: [] };
      return (await savePage(on, actor.organisationId, { id, revision: 1 }, page)).status;
    };
    const attach = async ({ videoId }: Lesson, on: Database = db) =>
      (await attachVideo(on, actor, videoId, PROBED)).status;
    const itemOf = async ({ itemId }: Lesson) =>
      (await db.select().from(courseItems).where(eq(courseItems.id, itemId)))[0];

    async function expectPageKept(lesson: Lesson) {
      const { pageId } = lesson;
      expect(await itemOf(lesson)).toMatchObject({ kind: 'page', pageId, videoId: null });
      const [page] = await db.select().from(lessonPages).where(eq(lessonPages.id, pageId));
      expect(page).toMatchObject({ doc: NEW_TEXT, revision: 2 });
    }

    it('stays when it was saved first and the video had to wait for it', async () => {
      const lesson = await completing();
      const answer = await whileChanging(
        pg,
        (other) => save(lesson, within(other)),
        () => attach(lesson),
      );
      expect(answer).toBe('item_changed');
      await expectPageKept(lesson);
    });

    it('waits for the video when that was first, and does not come back in its place', async () => {
      const lesson = await completing();
      let isSaved = false;
      await whileChanging(
        pg,
        (other) => attach(lesson, within(other)),
        () => save(lesson).then(() => (isSaved = true)),
        () => Promise.resolve(expect(isSaved).toBe(false)),
      );
      const { videoId } = lesson;
      expect(await itemOf(lesson)).toMatchObject({ kind: 'video', videoId, pageId: null });
    });

    it('stays or was replaced before, in whatever order they come, and none waits forever', async () => {
      const all = await Promise.all(Array.from({ length: ROUNDS }, completing));
      const answers = await Promise.all(
        all.map((lesson) => Promise.all([attach(lesson), save(lesson)])),
      );
      for (const [at, [attached, saved]] of answers.entries()) {
        expect(saved).toBe('saved');
        if (attached === 'item_changed') {
          await expectPageKept(all[at]);
        } else {
          expect(attached).toBe('attached');
          expect(await itemOf(all[at])).toMatchObject({ videoId: all[at].videoId });
        }
      }
    });
  },
);
