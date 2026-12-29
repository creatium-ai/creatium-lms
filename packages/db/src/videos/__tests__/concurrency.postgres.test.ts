import { eq } from 'drizzle-orm';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { MIGRATIONS_FOLDER } from '../../__tests__/test-db.js';
import { newPackage } from '../../__tests__/scorm-seeds.js';
import { fileItem, MiB, READY } from '../../__tests__/video-seeds.js';
import { type AuditActor } from '../../audit.js';
import { addScormPackage } from '../../courses/scorm/packages.js';
import { companyStorageBytes } from '../../company-storage.js';
import { deleteCourse } from '../../courses/delete.js';
import { saveCourseModules } from '../../courses/modules/index.js';
import { insertPerson } from '../../people/edit.js';
import * as schema from '../../schema.js';
import { attachVideo } from '../attach.js';
import { claimVideoGarbage } from '../sweep.js';
import { claimCompletion, startVideoUpload } from '../uploads.js';

const { courseItems, courses, organisations, users, videos } = schema;

// The in-process database has one connection. These need TEST_POSTGRES_URL, as CI sets it.
const url = process.env.TEST_POSTGRES_URL;
const AT_ONCE = 20;
const LIMITS = {
  maxBytes: 1000,
  partSize: 8 * 1024 * 1024,
  openPerCourse: 3,
  openPerOrganisation: 1000,
};
const PROBED = { contentType: 'video/mp4', codecs: 'avc1.64001f', durationSeconds: 60 } as const;

describe.skipIf(!url)('videos at the same moment, on real Postgres', { timeout: 120_000 }, () => {
  const name = `videos_${crypto.randomUUID().replaceAll('-', '')}`;
  let admin: pg.Client;
  let pool: pg.Pool;
  let db: NodePgDatabase<typeof schema>;
  let actor: AuditActor;

  beforeAll(async () => {
    admin = new pg.Client({ connectionString: url });
    await admin.connect();
    await admin.query(`create database ${name}`);
    const own = new URL(url as string);
    own.pathname = `/${name}`;
    pool = new pg.Pool({ connectionString: own.toString(), max: 2 * AT_ONCE });
    db = drizzle(pool, { schema });
    await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });
    const [org] = await db.insert(organisations).values({ name: 'videos' }).returning();
    const [person] = await db
      .insert(users)
      .values({ organisationId: org.id, email: 'author@example.test', status: 'active' })
      .returning();
    actor = { id: person.id, organisationId: org.id, requestId: 'req-c' };
  });

  afterAll(async () => {
    await pool.end();
    // Closed connections take a moment to leave; forcing them out throws where nobody listens.
    const drop = () => admin.query(`drop database if exists ${name}`);
    await vi.waitFor(drop, { timeout: 10_000, interval: 100 });
    await admin.end();
  });

  const start = (courseId: string) =>
    startVideoUpload(db, actor, { courseId, fileName: 'a.mp4', byteSize: 10 }, LIMITS);

  async function emptyCourse(): Promise<string> {
    const { organisationId } = actor;
    const [course] = await db.insert(courses).values({ organisationId, title: 'C' }).returning();
    return course.id;
  }

  async function completing() {
    const courseId = await emptyCourse();
    const started = await start(courseId);
    if (started.status !== 'started') {
      throw new Error(started.status);
    }
    await claimCompletion(db, actor.organisationId, started.video.id);
    return { courseId, videoId: started.video.id };
  }

  /** The file the course opens, also when the course is deleted. */
  const videoOf = async (courseId: string) =>
    (await db.select().from(courses).where(eq(courses.id, courseId)))[0].videoId;

  it('starts no more uploads for a course than it may have open', async () => {
    const courseId = await emptyCourse();
    const results = await Promise.all(Array.from({ length: AT_ONCE }, () => start(courseId)));
    expect(results.filter(({ status }) => status === 'started')).toHaveLength(3);
  });

  it('serialises a video reservation and a package for different courses in the same company', async () => {
    vi.stubEnv('COMPANY_MAX_STORAGE_MB', '1');
    try {
      const [first, second] = await db
        .insert(organisations)
        .values([{ name: 'Cedar' }, { name: 'Pine' }])
        .returning();
      const [film, lesson, other] = await db
        .insert(courses)
        .values([
          { organisationId: first.id, title: 'Film' },
          { organisationId: first.id, title: 'Lesson' },
          { organisationId: second.id, title: 'Guide' },
        ])
        .returning();
      const by = { id: null, organisationId: first.id, requestId: null };
      const upload = { courseId: film.id, fileName: 'lesson.mp4', byteSize: MiB };
      const race = await Promise.allSettled([
        startVideoUpload(db, by, upload, { ...LIMITS, maxBytes: MiB }),
        addScormPackage(db, by, newPackage(lesson.id, { totalBytes: MiB })),
        addScormPackage(
          db,
          { ...by, organisationId: second.id },
          newPackage(other.id, { totalBytes: MiB }),
        ),
      ]);
      expect(race[2]).toMatchObject({ status: 'fulfilled', value: { status: 'added' } });
      expect(race.filter((one) => one.status === 'rejected')).toMatchObject([
        { reason: { kind: 'storage' } },
      ]);
      const [record] = await db
        .select({ used: companyStorageBytes })
        .from(organisations)
        .where(eq(organisations.id, first.id));
      expect(record.used).toBe(MiB);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('attaches a file or deletes its course, and neither waits for the other forever', async () => {
    const all = await Promise.all(Array.from({ length: AT_ONCE }, completing));
    const outcomes = await Promise.all(
      all.map(async ({ courseId, videoId }) => {
        const [{ status }, deletion] = await Promise.all([
          attachVideo(db, actor, videoId, PROBED),
          deleteCourse(db, actor, courseId),
        ]);
        return { courseId, videoId, status, deletion };
      }),
    );
    expect(new Set(outcomes.map(({ deletion }) => deletion))).toEqual(new Set(['deleted']));
    // A deletion that comes first also ends the upload that is being completed.
    const answers = new Set(outcomes.map(({ status }) => status));
    expect(answers.difference(new Set(['attached', 'not_found', 'not_completing']))).toEqual(
      new Set(),
    );
    const kept = await Promise.all(outcomes.map(({ courseId }) => videoOf(courseId)));
    expect(kept).toEqual(
      outcomes.map(({ status, videoId }) => (status === 'attached' ? videoId : null)),
    );
  });

  it('never attaches a file once its course was deleted first', async () => {
    const { courseId, videoId } = await completing();
    expect(await deleteCourse(db, actor, courseId)).toBe('deleted');
    expect(await attachVideo(db, actor, videoId, PROBED)).toEqual({ status: 'not_completing' });
    expect(await videoOf(courseId)).toBeNull();
  });

  it('never sweeps a file that becomes a course’s while the sweep looks', async () => {
    const all = await Promise.all(Array.from({ length: AT_ONCE }, completing));
    await db
      .update(videos)
      .set({ expiresAt: new Date(0) })
      .where(eq(videos.state, 'completing'));
    const attaching = all.map(({ videoId }) => attachVideo(db, actor, videoId, PROBED));
    await Promise.all([...attaching, claimVideoGarbage(db, 1000), claimVideoGarbage(db, 1000)]);
    const played = await db
      .select({ state: videos.state })
      .from(courses)
      .innerJoin(videos, eq(videos.id, courses.videoId));
    expect(played.filter(({ state }) => state !== 'ready')).toEqual([]);
  });

  it('never sweeps a library video that a module takes as its course lets it go', async () => {
    const { organisationId } = actor;
    const take = async () => {
      const id = crypto.randomUUID();
      const file = { id, organisationId, storageKey: `videos/${id}`, fileName: 'a.mp4' };
      const sizes = { byteSize: 10, partSize: LIMITS.partSize, expiresAt: new Date() };
      await db.insert(videos).values({ ...file, ...sizes, ...READY });
      const { title, ...content } = fileItem(id);
      const [source] = await db
        .insert(courses)
        .values({ organisationId, title, ...content })
        .returning();
      return { source: source.id, target: await emptyCourse() };
    };
    const all = await Promise.all(Array.from({ length: AT_ONCE }, take));
    const statuses = await Promise.all(
      all.flatMap(({ source, target }) => [
        saveCourseModules(db, actor, {
          courseId: target,
          revision: 0,
          modules: [{ title: 'One', items: [{ libraryItemId: source }] }],
        }).then(({ status }) => status),
        db
          .update(courses)
          .set({ videoId: null, contentUrl: 'https://example.test/v.mp4' })
          .where(eq(courses.id, source))
          .then(() => 'let go'),
        claimVideoGarbage(db, 1000).then(() => 'swept'),
      ]),
    );
    expect(
      statuses.filter((one) => !['saved', 'not_offered', 'let go', 'swept'].includes(one)),
    ).toEqual([]);
    const played = await db
      .select({ state: videos.state })
      .from(courseItems)
      .innerJoin(videos, eq(videos.id, courseItems.videoId));
    expect(played).toHaveLength(statuses.filter((one) => one === 'saved').length);
    expect(played.filter(({ state }) => state !== 'ready')).toEqual([]);
  });

  it('completes uploads while people are added, and neither waits for the other forever', async () => {
    vi.stubEnv('COMPANY_MAX_STORAGE_MB', '1000');
    vi.stubEnv('COMPANY_MAX_PEOPLE', '1000');
    try {
      const all = await Promise.all(Array.from({ length: AT_ONCE }, completing));
      const added = all.map((_, at) =>
        db.transaction((tx) =>
          insertPerson(tx, actor, { email: `p${at}@example.test`, displayName: null }),
        ),
      );
      const attached = all.map(({ videoId }) => attachVideo(db, actor, videoId, PROBED));
      const settled = await Promise.allSettled([...added, ...attached]);
      const failed = settled.flatMap((one) => (one.status === 'rejected' ? [one.reason] : []));
      // On a slow computer one can give up waiting for the rules. Two that wait for each other
      // are a deadlock, which Postgres finds much sooner than that.
      expect(failed.filter(({ cause }) => cause?.code !== '55P03')).toEqual([]);
    } finally {
      vi.unstubAllEnvs();
    }
  });
});
