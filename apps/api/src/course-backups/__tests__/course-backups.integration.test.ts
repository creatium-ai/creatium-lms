import { randomUUID } from 'node:crypto';
import { CourseBackupList, CourseBackupSettings, ImportedCourse } from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import { seedCourse, seedCourseBackup } from '@open-lms/db/testing';
import { eq, isNull, sql } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { type Actor } from '../../__tests__/world.js';
import {
  type CourseWorld,
  filesIn,
  openCourseWorld,
} from '../../course-file/__tests__/course-world.js';
import { silentLog } from '../../http/request-context.js';
import { runCourseBackups } from '../sweep.js';

const {
  auditEvents,
  courseBackups,
  courseBackupChecks,
  courseBackupSettings,
  courses,
  enrolments,
} = schema;
const SETTINGS = '/course-backups/settings';
const FILES = '/course-backups';
const PLACE = 'course-backups/';

let w: CourseWorld;
let admin: Actor;
let author: Actor;
beforeAll(async () => {
  w = await openCourseWorld();
  admin = await w.actor(['it_admin']);
  author = await w.actor(['author']);
});
afterAll(() => w.close());
beforeEach(async () => {
  for (const table of [courseBackupSettings, courseBackupChecks, courseBackups]) {
    await w.db.delete(table);
  }
  // Only a draft can be deleted.
  const gone = { published: false, deletedAt: new Date() };
  await w.db.update(courses).set(gone).where(isNull(courses.deletedAt));
  for (const key of stored()) {
    await w.media.delete(key);
  }
  w.media.uploads.clear();
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

const turnOn = (keep = 2) => admin.call('put', SETTINGS, { every: 'weekly', keep });
const settings = async () => CourseBackupSettings.parse((await admin.call('get', SETTINGS)).body);
const list = async () => CourseBackupList.parse((await admin.call('get', FILES)).body).items;
const stored = () => w.media.keys().filter((key) => key.startsWith(PLACE));
const run = (now?: number) =>
  runCourseBackups(
    {
      db: w.db,
      stores: { packages: w.media, videos: w.media },
      media: w.media,
      log: silentLog,
      stopping: new AbortController().signal,
    },
    now,
  );
/** A week later every course has its turn again. */
async function nextRound() {
  await w.db.update(courseBackupChecks).set({ checkedAt: sql`now() - interval '8 days'` });
  await w.db.update(courseBackupSettings).set({ roundAt: sql`now() - interval '8 days'` });
  return run();
}
const rename = (id: string, title: string) =>
  w.db.update(courses).set({ title }).where(eq(courses.id, id));

/** The bytes of one file, as the browser gets them. */
async function taken(id: string): Promise<Buffer> {
  const [row] = await w.db.select().from(courseBackups).where(eq(courseBackups.id, id));
  const object = w.media.objects.get(row.storageKey) as { bytes: Buffer } | undefined;
  if (!object) {
    throw new Error('not in storage');
  }
  return object.bytes;
}

describe('a round', () => {
  it('makes nothing while it is off', async () => {
    await w.wholeCourse(author);
    expect(await run()).toEqual({ succeeded: 0, failed: 0 });
    expect(stored()).toEqual([]);
  });

  it('keeps the file a person would download, without learners and without a record', async () => {
    const course = await w.wholeCourse(author);
    const { id: userId } = await w.actor([]);
    await w.db.insert(enrolments).values({ organisationId: w.org, courseId: course, userId });
    await turnOn();
    const records = await w.db.$count(auditEvents);
    expect(await run()).toEqual({ succeeded: 1, failed: 0 });
    expect(await w.db.$count(auditEvents)).toBe(records);
    const [file] = await list();
    const [kept, exported] = [
      await filesIn(await taken(file.id)),
      await filesIn(await w.download(author, course)),
    ];
    expect([...kept]).toEqual([...exported]);
    expect(Buffer.concat([...kept.values()]).includes(userId)).toBe(false);
    expect(file).toMatchObject({ title: 'Brände löschen', byteSize: expect.any(Number) });
    expect(await settings()).toMatchObject({ waiting: 0, notMade: { count: 0 } });
  });

  it('makes no second copy of a course that did not change', async () => {
    await w.wholeCourse(author);
    await turnOn();
    await run();
    const before = [await list(), stored()];
    await nextRound();
    expect([await list(), stored()]).toEqual(before);
    expect(w.media.uploads.size).toBe(0);
  });

  it('replaces the oldest automatic file, in storage too, and no other', async () => {
    const course = await seedCourse(w.db, w.org, { title: 'One' });
    await turnOn(2);
    await run();
    const [oldest] = stored();
    for (const title of ['Two', 'Three']) {
      await rename(course, title);
      await nextRound();
    }
    expect((await list()).map(({ title }) => title)).toEqual(['Three', 'Two']);
    await run();
    expect(stored()).toHaveLength(2);
    expect(stored()).not.toContain(oldest);
  });

  it('says which course got no file, and why', async () => {
    const course = await seedCourse(w.db, w.org, { title: 'Too much' });
    await seedCourseBackup(w.db, { organisationId: w.org, byteSize: 2 * 1024 ** 2 });
    await turnOn();
    vi.stubEnv('COMPANY_MAX_STORAGE_MB', '1');
    await run();
    expect((await settings()).notMade).toEqual({
      count: 1,
      first: [{ id: course, title: 'Too much', why: 'no_room' }],
    });
  });

  it('fits in a full company when it takes the place of an older file', async () => {
    const courseId = await seedCourse(w.db, w.org, { title: 'Full' });
    const byteSize = 2 * 1024 ** 2;
    await seedCourseBackup(w.db, { organisationId: w.org, courseId, byteSize });
    await turnOn(1);
    vi.stubEnv('COMPANY_MAX_STORAGE_MB', '1');
    await run();
    expect((await settings()).notMade.count).toBe(0);
    expect((await list()).map(({ title }) => title)).toEqual(['Full']);
  });

  it('leaves nothing behind when storage fails, and tries again hours later', async () => {
    await seedCourse(w.db, w.org);
    await turnOn();
    const longAgo = sql`now() - interval '9 days'`;
    await w.db.update(courses).set({ createdAt: longAgo }).where(isNull(courses.deletedAt));
    vi.spyOn(w.media, 'putPart').mockRejectedValueOnce(new Error('storage is away'));
    expect(await run()).toEqual({ succeeded: 0, failed: 1 });
    expect([stored(), w.media.uploads.size, await w.db.$count(courseBackups)]).toEqual([[], 0, 0]);
    expect((await settings()).notMade.first[0].why).toBe('failed');
    expect(await run()).toEqual({ succeeded: 0, failed: 0 });
    await w.db.update(courseBackupSettings).set({ roundAt: sql`now() - interval '1 day'` });
    await w.db.update(courseBackupChecks).set({ checkedAt: sql`now() - interval '7 hours'` });
    expect(await run()).toEqual({ succeeded: 1, failed: 0 });
    expect(await list()).toHaveLength(1);
  });

  it('drops parts that a server left a day ago, and no other upload', async () => {
    await w.media.start(`${PLACE}left`);
    await w.media.start('videos/now');
    await run();
    expect(w.media.uploads.size).toBe(2);
    await run(Date.now() + 25 * 60 * 60 * 1000);
    expect([...w.media.uploads.values()].map(({ key }) => key)).toEqual(['videos/now']);
    w.media.uploads.clear();
  });
});

describe('one file', () => {
  async function oneFile() {
    const course = await w.wholeCourse(author);
    await turnOn();
    await run();
    const [file] = await list();
    return { course, file };
  }

  it('is downloaded by who manages courses, and that is on record', async () => {
    const { course, file } = await oneFile();
    const path = `${FILES}/${file.id}/file`;
    const res = await author.call('get', path);
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('application/zip');
    expect(res.headers['content-disposition']).toMatch(/\d{4}-\d\d-\d\d\.zip/);
    expect(Number(res.headers['content-length'])).toBe(file.byteSize);
    const [record] = await w.db
      .select()
      .from(auditEvents)
      .where(eq(auditEvents.action, 'course.backup_downloaded'));
    expect(record).toMatchObject({ actorId: author.id, targetId: course });
    expect((await (await w.actor([])).call('get', path)).status).toBe(403);
    expect((await author.call('get', `${FILES}/${randomUUID()}/file`)).status).toBe(404);
  });

  it('becomes a new draft, once per key, and the course stays', async () => {
    const { course, file } = await oneFile();
    await rename(course, 'Changed since');
    const path = `${FILES}/${file.id}/restore?key=${randomUUID()}`;
    const res = await author.call('post', path);
    expect(res.status).toBe(201);
    const made = ImportedCourse.parse(res.body).course;
    expect(made).toMatchObject({ title: 'Brände löschen', published: false });
    expect(made.id).not.toBe(course);
    expect(made.moduleCounts).toEqual({ modules: 3, items: 8 });
    expect(ImportedCourse.parse((await author.call('post', path)).body).course.id).toBe(made.id);
    const there = await w.db.select().from(courses).where(isNull(courses.deletedAt));
    expect(there.map(({ title }) => title).sort()).toEqual(['Brände löschen', 'Changed since']);
  });

  it('is deleted by who runs the LMS, from storage too', async () => {
    const { file } = await oneFile();
    const path = `${FILES}/${file.id}`;
    expect((await author.call('delete', path)).status).toBe(403);
    expect((await admin.call('delete', path)).status).toBe(204);
    expect((await admin.call('delete', path)).status).toBe(404);
    expect(await list()).toEqual([]);
    await run();
    expect(stored()).toEqual([]);
  });

  it('can be restored after its course was deleted', async () => {
    const { course, file } = await oneFile();
    expect((await author.call('delete', `/courses/${course}`)).status).toBeLessThan(300);
    expect((await author.call('post', `${FILES}/${file.id}/restore`)).status).toBe(201);
  });
});

describe('the choice', () => {
  it('is for who runs the LMS', async () => {
    expect((await author.call('get', SETTINGS)).status).toBe(403);
    expect((await author.call('put', SETTINGS, { every: null, keep: 1 })).status).toBe(403);
    expect(await settings()).toMatchObject({ every: null, keep: null, available: true });
  });

  it('counts the files toward what the company stores', async () => {
    await seedCourseBackup(w.db, { organisationId: w.org, byteSize: 2 * 1024 ** 2 });
    vi.stubEnv('COMPANY_MAX_STORAGE_MB', '1');
    const body = { contentType: 'image/png', data: 'iVBORw0KGgo=' };
    const course = await seedCourse(w.db, w.org);
    const res = await author.call('put', `/courses/${course}/picture`, body);
    expect(res.body.error.code).toBe('company_storage_limit');
  });
});
