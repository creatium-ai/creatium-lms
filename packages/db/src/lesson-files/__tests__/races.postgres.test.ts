import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { seedCourse, unnamed } from '../../__tests__/course-seeds.js';
import { DAYS_AGO, FILE_ITEM, seedLessonFile } from '../../__tests__/file-seeds.js';
import { type TestDb } from '../../__tests__/test-db.js';
import { openRealPostgres, type RealPostgres } from '../../__tests__/real-postgres.js';
import { saveCourseModules } from '../../courses/modules/index.js';
import { findLibraryItem, updateLibraryItem } from '../../library/index.js';
import { seedLibraryItem } from '../../__tests__/library-seeds.js';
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

  const fileContent = (fileId: string) =>
    ({ kind: 'file', contentUrl: null, completionRule: 'on_confirm', fileId }) as const;

  /** A lesson with a file, and two authors who saw it. `replace` is one of them saving another. */
  async function seenByTwo(place: 'course' | 'library') {
    const first = await seedLessonFile(real.db, org);
    if (place === 'library') {
      const id = await seedLibraryItem(real.db, org, { ...FILE_ITEM, fileId: first });
      const now = async () => (await findLibraryItem(real.db, org, id))!;
      const { updatedAt } = await now();
      const replace = async (fileId: string) => {
        const content = fileContent(fileId);
        const sent = await updateLibraryItem(real.db, unnamed(org), id, { content }, updatedAt);
        return sent === 'changed_elsewhere' ? 'refused' : 'saved';
      };
      return { replace, holds: async () => (await now()).fileId };
    }
    const courseId = await seedCourse(real.db, org, EMPTY);
    const save = (fileId: string, revision: number, id?: string) => {
      const item = { id, title: 'Rules', description: null, content: fileContent(fileId) };
      const modules = [{ title: 'One', items: [item] }];
      return saveCourseModules(real.db, unnamed(org), { courseId, revision, modules });
    };
    const made = await save(first, 0);
    if (made.status !== 'saved') {
      throw new Error(`the lesson was not made: ${made.status}`);
    }
    const { revision, modules } = made.course;
    const [{ id }] = modules[0].items;
    const replace = async (fileId: string) => {
      const { status } = await save(fileId, revision, id);
      return status === 'modules_changed' ? 'refused' : status;
    };
    const holds = async () => {
      const [item] = await real.db.select().from(courseItems).where(eq(courseItems.id, id));
      return item.fileId;
    };
    return { replace, holds };
  }

  it.each(['course', 'library'] as const)(
    'refuses a slow replacement in the %s that ends after a newer one',
    async (place) => {
      const { replace, holds } = await seenByTwo(place);
      const file = { fileName: 'a.pdf', byteSize: 10 };
      const slow = await startLessonFile(real.db, unnamed(org), file);
      const quick = await startLessonFile(real.db, unnamed(org), file);
      await finishLessonFile(real.db, unnamed(org), quick.id, 'application/pdf');
      expect(await replace(quick.id)).toBe('saved');
      await finishLessonFile(real.db, unnamed(org), slow.id, 'application/pdf');
      expect(await replace(slow.id)).toBe('refused');
      expect(await holds()).toBe(quick.id);
    },
  );

  it.each(['course', 'library'] as const)(
    'keeps one of two replacements in the %s at the same moment, and refuses the other',
    async (place) => {
      for (let round = 0; round < 15; round += 1) {
        const { replace, holds } = await seenByTwo(place);
        const files = [await seedLessonFile(real.db, org), await seedLessonFile(real.db, org)];
        const ends = await Promise.all(files.map(replace));
        expect([...ends].sort()).toEqual(['refused', 'saved']);
        expect(await holds()).toBe(files[ends.indexOf('saved')]);
      }
    },
  );

  it('lets in only the uploads that fit, however many start at once', async () => {
    vi.stubEnv('COMPANY_MAX_STORAGE_MB', '1');
    const file = { fileName: 'a.pdf', byteSize: MiB / 4 };
    const starts = Array.from({ length: 10 }, () => startLessonFile(real.db, unnamed(org), file));
    const results = await Promise.allSettled(starts);
    vi.unstubAllEnvs();
    expect(results.filter(({ status }) => status === 'fulfilled')).toHaveLength(4);
  });
});
