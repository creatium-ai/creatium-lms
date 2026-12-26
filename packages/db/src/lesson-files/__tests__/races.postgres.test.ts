import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { seedCourse, unnamed } from '../../__tests__/course-seeds.js';
import { DAYS_AGO, seedLessonFile } from '../../__tests__/file-seeds.js';
import { type TestDb } from '../../__tests__/test-db.js';
import { openRealPostgres, type RealPostgres } from '../../__tests__/real-postgres.js';
import { saveCourseModules } from '../../courses/modules/index.js';
import * as schema from '../../schema.js';
import { newLms } from '../../move/new-lms.js';
import { newLms as seedNewLms } from '../../move/__tests__/arriving.js';
import { claimLessonFileGarbage, finishLessonFile, startLessonFile } from '../index.js';

const { companyArrivals, courseItems, lessonFiles, organisations, users } = schema;

// The in-process database has one connection. These need TEST_POSTGRES_URL, as CI sets it.
const url = process.env.TEST_POSTGRES_URL;
const EMPTY = { published: false, kind: null, contentUrl: null, completionRule: null };
const MiB = 1024 * 1024;

describe.skipIf(!url)('lesson files at the same moment', { timeout: 120_000 }, () => {
  let real: RealPostgres;
  let org: string;

  beforeAll(async () => {
    real = await openRealPostgres(url as string, 'lesson_files');
  });
  beforeEach(async () => {
    const [row] = await real.db.insert(organisations).values({ name: 'files' }).returning();
    org = row.id;
  });
  afterAll(() => real.close());

  it('never takes a file from a lesson that is being saved with it', async () => {
    for (let round = 0; round < 25; round += 1) {
      const fileId = await seedLessonFile(real.db, org);
      await real.db
        .update(lessonFiles)
        .set({ createdAt: DAYS_AGO, readyAt: DAYS_AGO, unusedSince: DAYS_AGO })
        .where(eq(lessonFiles.id, fileId));
      const courseId = await seedCourse(real.db, org, EMPTY);
      const content = {
        kind: 'file',
        contentUrl: null,
        completionRule: 'on_confirm',
        fileId,
      } as const;
      const items = [{ title: 'Rules', description: null, content }];
      const modules = [{ title: 'One', items }];
      const [saved] = await Promise.all([
        saveCourseModules(real.db, unnamed(org), { courseId, revision: 0, modules }),
        claimLessonFileGarbage(real.db),
      ]);
      const [file] = await real.db.select().from(lessonFiles).where(eq(lessonFiles.id, fileId));
      const named = await real.db.$count(courseItems, eq(courseItems.fileId, fileId));
      expect([saved.status, file.state, named]).toEqual(
        named > 0 ? ['saved', 'ready', 1] : ['no_such_file', 'deleting', 0],
      );
    }
  });

  it('keeps no upload that a move which is finishing did not see', async () => {
    // Of its own: an LMS that has other companies is not a new one.
    const fresh = await openRealPostgres(url as string, 'lesson_files_move');
    onTestFinished(() => fresh.close());
    const adminId = await seedNewLms(fresh.db as unknown as TestDb, 'mover@example.test');
    const [{ organisationId }] = await fresh.db.select().from(users).where(eq(users.id, adminId));
    const file = { fileName: 'a.pdf', byteSize: 10 };
    const arrival = { organisationId, adminId, origin: 'https://old.example.test', company: 'Oak' };
    const sealed = { sealedKey: 'sealed', sealedWith: 'key', counts: {}, files: 0, bytes: 0 };
    for (let round = 0; round < 25; round += 1) {
      await fresh.db.delete(companyArrivals);
      await fresh.db.delete(lessonFiles).where(eq(lessonFiles.organisationId, organisationId));
      await fresh.db.insert(companyArrivals).values({ ...arrival, ...sealed, step: 'copying' });
      const { id } = await startLessonFile(fresh.db, unnamed(organisationId), file);
      const check = fresh.db.transaction(async (tx) => {
        const empty = !!(await newLms(tx, adminId));
        if (empty) {
          await tx.update(companyArrivals).set({ step: 'finishing' });
        }
        return empty;
      });
      const [upload, empty] = await Promise.allSettled([
        finishLessonFile(fresh.db, unnamed(organisationId), id, 'application/pdf'),
        check,
      ]);
      // Either the check saw the file, or its upload is refused and says so.
      expect(empty).toEqual({ status: 'fulfilled', value: upload.status === 'rejected' });
    }
  });

  it('lets in only the uploads that fit, however many start at once', async () => {
    vi.stubEnv('COMPANY_MAX_STORAGE_MB', '1');
    const file = { fileName: 'a.pdf', byteSize: MiB / 4 };
    const starts = Array.from({ length: 10 }, () => startLessonFile(real.db, unnamed(org), file));
    const results = await Promise.allSettled(starts);
    vi.unstubAllEnvs();
    expect(results.filter(({ status }) => status === 'fulfilled')).toHaveLength(4);
  });
});
