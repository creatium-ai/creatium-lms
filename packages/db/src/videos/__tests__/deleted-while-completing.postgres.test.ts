import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { openRealPostgres, type RealPostgres } from '../../__tests__/real-postgres.js';
import { seedModule } from '../../__tests__/module-seeds.js';
import { PART } from '../../__tests__/video-seeds.js';
import { type AuditActor } from '../../audit.js';
import { companyStorageBytes } from '../../company-storage.js';
import { type PackageTarget } from '../../courses/modules/packages.js';
import { deleteCourse } from '../../courses/delete.js';
import { restoreCourse } from '../../courses/restore.js';
import * as schema from '../../schema.js';
import { type Database } from '../../sign-in.js';
import { attachVideo } from '../attach.js';
import {
  claimCompletion,
  endVideoUpload,
  leasePart,
  reopenUpload,
  startVideoUpload,
} from '../uploads.js';

const { auditEvents, courseItems, courses, organisations, videos } = schema;

// The in-process database has one connection. These need TEST_POSTGRES_URL, as CI sets it.
const url = process.env.TEST_POSTGRES_URL;
const ROUNDS = 20;
const BYTES = 1000;
const LIMITS = { maxBytes: BYTES, partSize: PART, openPerCourse: 3, openPerOrganisation: 1000 };
const PROBED = { contentType: 'video/mp4', codecs: 'avc1.64001f', durationSeconds: 60 } as const;

describe.skipIf(!url)(
  'a video that is being completed when its course is deleted, on real Postgres',
  { timeout: 120_000 },
  () => {
    let pg: RealPostgres;
    let db: Database;
    let actor: AuditActor;
    let courseId: string;

    beforeAll(async () => {
      pg = await openRealPostgres(url ?? '', 'deleted_while_completing');
      db = pg.db as unknown as Database;
    });
    afterAll(() => pg.close());
    beforeEach(async () => {
      const name = crypto.randomUUID();
      const [org] = await db.insert(organisations).values({ name }).returning();
      actor = { organisationId: org.id, id: null, requestId: null };
      courseId = await newCourse();
    });

    async function newCourse(): Promise<string> {
      const { organisationId } = actor;
      const [course] = await db.insert(courses).values({ organisationId, title: 'C' }).returning();
      return course.id;
    }
    async function completing(course = courseId, target?: PackageTarget): Promise<string> {
      const upload = { courseId: course, target, fileName: 'a.mp4', byteSize: BYTES };
      const started = await startVideoUpload(db, actor, upload, LIMITS);
      if (started.status !== 'started') {
        throw new Error(started.status);
      }
      await claimCompletion(db, actor.organisationId, started.video.id);
      return started.video.id;
    }
    const attach = async (videoId: string) =>
      (await attachVideo(db, actor, videoId, PROBED)).status;
    const videoOf = async (id = courseId) =>
      (await db.select().from(courses).where(eq(courses.id, id)))[0].videoId;
    const stateOf = async (id: string) =>
      (await db.select().from(videos).where(eq(videos.id, id)))[0].state;
    async function deletedAndRestored(id = courseId): Promise<void> {
      expect(await deleteCourse(db, actor, id)).toBe('deleted');
      expect(await restoreCourse(db, actor, id)).toMatchObject({ status: 'restored' });
    }

    it('does not take the place of the one that was added after a restore', async () => {
      const old = await completing();
      await deletedAndRestored();
      const added = await completing();
      expect(await attach(added)).toBe('attached');

      expect(await attach(old)).toBe('not_completing');
      expect(await videoOf()).toBe(added);
      const attached = eq(auditEvents.action, 'course.video_attached');
      const events = await db.select().from(auditEvents).where(attached);
      expect(events.filter(({ targetId }) => targetId === courseId)).toMatchObject([
        { details: { videoId: added } },
      ]);
    });

    it('does not come to a restored course that has nothing else', async () => {
      const old = await completing();
      await deletedAndRestored();
      expect(await attach(old)).toBe('not_completing');
      expect(await videoOf()).toBeNull();
    });

    it('cannot be opened again by the one who was completing it', async () => {
      const old = await completing();
      await deletedAndRestored();
      await reopenUpload(db, old);
      expect(await endVideoUpload(db, actor, old, { refused: 'unreadable' })).toBe(false);
      expect(await claimCompletion(db, actor.organisationId, old)).toBeUndefined();
      expect(await leasePart(db, actor.organisationId, old)).toBeUndefined();
      expect(await stateOf(old)).toBe('deleting');
    });

    it('takes no room any more', async () => {
      const usedBy = async () => {
        const mine = eq(organisations.id, actor.organisationId);
        const [row] = await db
          .select({ used: companyStorageBytes })
          .from(organisations)
          .where(mine);
        return row.used;
      };
      await completing();
      expect(await usedBy()).toBe(BYTES);
      await deletedAndRestored();
      expect(await usedBy()).toBe(0);
    });

    it('is either there before the delete or never, when both come at once', async () => {
      const all = await Promise.all(
        Array.from({ length: ROUNDS }, async () => {
          const id = await newCourse();
          return { id, videoId: await completing(id) };
        }),
      );
      await Promise.all(
        all.flatMap(({ id, videoId }) => [
          attach(videoId).then((status) => ({ id, status })),
          deletedAndRestored(id),
        ]),
      );
      for (const { id, videoId } of all) {
        const played = await videoOf(id);
        expect([await stateOf(videoId), played]).toEqual(
          played ? ['ready', videoId] : ['deleting', null],
        );
      }
    });

    it('is a lesson before the delete or never, too, when it was for a module', async () => {
      const { organisationId } = actor;
      const all = await Promise.all(
        Array.from({ length: ROUNDS }, async () => {
          const id = await newCourse();
          const module = await seedModule(db, { organisationId, courseId: id });
          return { id, videoId: await completing(id, { moduleId: module.id }) };
        }),
      );
      await Promise.all(
        all.flatMap(({ id, videoId }) => [attach(videoId), deletedAndRestored(id)]),
      );
      for (const { id, videoId } of all) {
        const items = await db.select().from(courseItems).where(eq(courseItems.courseId, id));
        const played = items.map((item) => item.videoId);
        expect([await stateOf(videoId), played]).toEqual(
          played.length > 0 ? ['ready', [videoId]] : ['deleting', []],
        );
      }
    });
  },
);
