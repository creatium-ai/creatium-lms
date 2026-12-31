import { and, eq, isNotNull, sql } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { expireRemovedLessons, seedInModules } from '../../__tests__/course-item-seeds.js';
import { LINK_CONTENT, seedCourse, unnamed } from '../../__tests__/course-seeds.js';
import { DAYS_AGO, FILE_ITEM, seedLessonFile } from '../../__tests__/file-seeds.js';
import { seedLibraryItem } from '../../__tests__/library-seeds.js';
import { newPackage } from '../../__tests__/scorm-seeds.js';
import {
  openTestDb,
  seedOrganisation,
  seedPerson,
  type OpenTestDb,
} from '../../__tests__/test-db.js';
import { MoveFinishingError } from '../../company-access.js';
import { companyStorageBytes } from '../../company-storage.js';
import { copyCourse } from '../../courses/copy/index.js';
import { addScormPackage } from '../../courses/scorm/packages.js';
import {
  findCourseModules,
  saveCourseModules,
  type SentModule,
} from '../../courses/modules/index.js';
import { addLibraryItem, setLibraryItemArchived, updateLibraryItem } from '../../library/index.js';
import * as schema from '../../schema.js';
import {
  claimLessonFileGarbage,
  dropLessonFile,
  finishLessonFile,
  forgetLessonFiles,
  lessonFileFor,
  startLessonFile,
} from '../index.js';

const { attempts, auditEvents, companyArrivals, courseItems, lessonFiles, organisations } = schema;
const MiB = 1024 * 1024;
const EMPTY = { published: false, kind: null, contentUrl: null, completionRule: null };
const OLD = {
  createdAt: DAYS_AGO,
  readyAt: DAYS_AGO,
  unusedSince: DAYS_AGO,
} as unknown as { readyAt: Date };
const NO_ID = '00000000-0000-4000-8000-000000000000';

let t: OpenTestDb;
let org: string;
let other: string;

beforeAll(async () => {
  t = await openTestDb();
});
beforeEach(async () => {
  org = await seedOrganisation(t.db);
  other = await seedOrganisation(t.db);
});
afterEach(() => vi.unstubAllEnvs());
afterAll(() => t.close());

const fileContent = (fileId: string) => ({
  kind: 'file' as const,
  contentUrl: null,
  completionRule: 'on_confirm' as const,
  fileId,
});
const lesson = (fileId: string) => ({
  title: 'Rules',
  description: null,
  content: fileContent(fileId),
});
/** As if a day went by since a sweep first saw that nothing names it. */
const aDayLater = (id: string) =>
  t.db
    .update(lessonFiles)
    .set({ unusedSince: DAYS_AGO })
    .where(and(eq(lessonFiles.id, id), isNotNull(lessonFiles.unusedSince)));
const save = (courseId: string, items: SentModule['items'], revision = 0) =>
  saveCourseModules(t.db, unnamed(org), { courseId, revision, modules: [{ title: 'One', items }] });
const itemsOf = (courseId: string) =>
  t.db.select().from(courseItems).where(eq(courseItems.courseId, courseId));
const rowOf = async (id: string) => {
  const [row] = await t.db.select().from(lessonFiles).where(eq(lessonFiles.id, id));
  return row as typeof row | undefined;
};
const used = async (id = org) => {
  const [{ bytes }] = await t.db
    .select({ bytes: companyStorageBytes })
    .from(organisations)
    .where(eq(organisations.id, id));
  return bytes;
};
/** Which of these the sweep takes. The rows of other tests are left out of the answer. */
const swept = async (...ids: string[]) => {
  const taken = (await claimLessonFileGarbage(t.db, 1000)).map(({ id }) => id);
  return ids.filter((id) => taken.includes(id));
};

describe('uploading a file', () => {
  const file = { fileName: 'Rules.pdf', byteSize: MiB };
  const PDF = 'application/pdf' as const;

  it('writes the row first, and it is there to use once its type is known', async () => {
    const started = await startLessonFile(t.db, unnamed(org), file);
    expect(started).toMatchObject({ ...file, state: 'storing', contentType: null });
    expect(started.storageKey).toBe(`lesson-files/${org}/${started.id}`);
    const ready = await finishLessonFile(t.db, unnamed(org), started.id, PDF);
    expect(ready).toMatchObject({ state: 'ready', contentType: PDF, readyAt: expect.any(Date) });
    const records = await t.db
      .select()
      .from(auditEvents)
      .where(eq(auditEvents.targetId, ready!.id));
    expect(records).toMatchObject([
      { action: 'lesson_file.uploaded', targetType: 'lesson_file', details: { contentType: PDF } },
    ]);
  });

  it('can only be kept under its own place in storage', async () => {
    const { id } = await startLessonFile(t.db, unnamed(org), file);
    const place = `lesson-files/${org}/${id}`;
    for (const storageKey of [place.slice(0, -1), `lesson-files/${other}/${id}`, `x/${place}`]) {
      const moved = t.db.update(lessonFiles).set({ storageKey }).where(eq(lessonFiles.id, id));
      await expect(moved).rejects.toMatchObject({
        cause: { constraint: 'lesson_files_storage_key_own' },
      });
    }
  });

  it('says whether it was dropped: one that is ready stays', async () => {
    const { id } = await startLessonFile(t.db, unnamed(org), file);
    await finishLessonFile(t.db, unnamed(org), id, PDF);
    expect(await dropLessonFile(t.db, unnamed(org), id, { refused: false })).toBe(false);
    expect(await rowOf(id)).toMatchObject({ state: 'ready' });
  });

  it('is handed to the clean-up when it was refused, and never comes back', async () => {
    const { id } = await startLessonFile(t.db, unnamed(org), file);
    expect(await dropLessonFile(t.db, unnamed(org), id, { refused: true })).toBe(true);
    expect(await finishLessonFile(t.db, unnamed(org), id, PDF)).toBeUndefined();
    const records = await t.db.select().from(auditEvents).where(eq(auditEvents.targetId, id));
    expect(records.map(({ action }) => action)).toEqual(['lesson_file.refused']);
    expect(await swept(id)).toEqual([id]);
    await forgetLessonFiles(t.db, [id]);
    expect(await rowOf(id)).toBeUndefined();
  });

  it('holds its room from the start, so a second one cannot pass the limit', async () => {
    vi.stubEnv('COMPANY_MAX_STORAGE_MB', '1');
    const start = (byteSize: number) => startLessonFile(t.db, unnamed(org), { ...file, byteSize });
    const { id } = await start(MiB - 10);
    await expect(start(11)).rejects.toMatchObject({ kind: 'storage' });
    await dropLessonFile(t.db, unnamed(org), id, { refused: false });
    expect((await start(MiB)).state).toBe('storing');
  });
});

describe('uploading while a company moves here', () => {
  const file = { fileName: 'Rules.pdf', byteSize: 10 };
  const PDF = 'application/pdf' as const;

  it.each(['finishing', 'opening'] as const)('is refused while the move is %s', async (step) => {
    const { id } = await startLessonFile(t.db, unnamed(org), file);
    const adminId = await seedPerson(t.db, org);
    const arrival = { organisationId: org, adminId, origin: 'https://old.example.test' };
    const sealed = { sealedKey: 'sealed', sealedWith: 'key', counts: {}, files: 0, bytes: 0 };
    await t.db.insert(companyArrivals).values({ ...arrival, ...sealed, company: 'Oak', step });
    const start = startLessonFile(t.db, unnamed(org), file);
    await expect(start).rejects.toThrow(MoveFinishingError);
    const finish = finishLessonFile(t.db, unnamed(org), id, PDF);
    await expect(finish).rejects.toThrow(MoveFinishingError);
    expect(await rowOf(id)).toMatchObject({ state: 'storing' });
    await t.db.update(companyArrivals).set({ step: 'copying' });
    expect(await finishLessonFile(t.db, unnamed(org), id, PDF)).toMatchObject({ state: 'ready' });
  });
});

describe('the bytes that count for a company', () => {
  it('has each file once, however many lessons share it', async () => {
    const fileId = await seedLessonFile(t.db, org, { ...OLD, byteSize: 700 });
    const courseId = await seedCourse(t.db, org, EMPTY);
    await save(courseId, [lesson(fileId), lesson(fileId)]);
    await seedLibraryItem(t.db, org, { ...FILE_ITEM, fileId });
    expect(await used()).toBe(700);
    expect(await used(other)).toBe(0);
  });

  it('has every file that is stored, named or not, until the clean-up takes it', async () => {
    const arriving = { state: 'storing', contentType: null, readyAt: null } as const;
    await seedLessonFile(t.db, org, { byteSize: 1 });
    await seedLessonFile(t.db, org, { ...arriving, byteSize: 20 });
    const forgotten = await seedLessonFile(t.db, org, { ...OLD, byteSize: 300 });
    const broken = await seedLessonFile(t.db, org, { ...OLD, ...arriving, byteSize: 4000 });
    // An old one can still be put in a lesson, so its room is not given to another file.
    expect(await used()).toBe(4321);
    expect(await swept(forgotten, broken)).toEqual([forgotten, broken]);
    expect(await used()).toBe(21);
  });
});

describe('saving a lesson that is a file', () => {
  it('keeps the file by its id, and gives it back', async () => {
    const fileId = await seedLessonFile(t.db, org);
    const courseId = await seedCourse(t.db, org, EMPTY);
    expect(await save(courseId, [lesson(fileId)])).toMatchObject({ status: 'saved' });
    const read = await findCourseModules(t.db, org, courseId);
    expect(read?.modules[0].items).toMatchObject([fileContent(fileId)]);
  });

  it.each([
    ['is of another company', () => seedLessonFile(t.db, other)],
    ['is not there', () => Promise.resolve(NO_ID)],
    [
      'is still arriving',
      () => seedLessonFile(t.db, org, { state: 'storing', contentType: null, readyAt: null }),
    ],
    ['is being removed', () => seedLessonFile(t.db, org, { state: 'deleting' })],
  ])('is refused for one that %s, in a course and in the library', async (_, seed) => {
    const fileId = await seed();
    const courseId = await seedCourse(t.db, org, EMPTY);
    expect(await save(courseId, [lesson(fileId)])).toEqual({ status: 'no_such_file', fileId });
    expect(await itemsOf(courseId)).toEqual([]);
    const content = fileContent(fileId);
    const added = await addLibraryItem(t.db, unnamed(org), {
      title: 'A',
      description: null,
      content,
    });
    expect(added).toBe('no_such_file');
    const link = await seedLibraryItem(t.db, org);
    expect(await updateLibraryItem(t.db, unnamed(org), link, { content })).toBe('no_such_file');
  });

  it('changes the file of a lesson that people started, but not its kind', async () => {
    const fileId = await seedLessonFile(t.db, org);
    const {
      courseId,
      id: enrolmentId,
      items,
    } = await seedInModules(t.db, org, [{ ...FILE_ITEM, fileId }]);
    const [id] = items;
    const attempt = { organisationId: org, enrolmentId, itemId: id, number: 2 };
    await t.db.insert(attempts).values(attempt);
    const kept = { id, title: 'Rules', description: null };
    expect(await save(courseId, [{ ...kept, content: LINK_CONTENT }])).toEqual({
      status: 'kind_in_use',
    });
    const newer = await seedLessonFile(t.db, org);
    expect(await save(courseId, [{ ...kept, content: fileContent(newer) }])).toMatchObject({
      status: 'saved',
    });
    expect(await itemsOf(courseId)).toMatchObject([{ id, fileId: newer }]);
  });

  it('shares the file with a copy from the library and with a copied course', async () => {
    const fileId = await seedLessonFile(t.db, org);
    const libraryItemId = await seedLibraryItem(t.db, org, { ...FILE_ITEM, fileId });
    const courseId = await seedCourse(t.db, org, EMPTY);
    expect(await save(courseId, [{ libraryItemId }])).toMatchObject({ status: 'saved' });
    expect(await itemsOf(courseId)).toMatchObject([{ kind: 'file', fileId }]);
    const copy = await copyCourse(t.db, unnamed(org), courseId);
    const { course } = copy as { course: { id: string } };
    expect(await itemsOf(course.id)).toMatchObject([{ kind: 'file', fileId }]);
    expect(await t.db.$count(lessonFiles, eq(lessonFiles.organisationId, org))).toBe(1);
  });
});

describe('the clean-up', () => {
  it('takes what nothing names after a day, and uploads that never ended', async () => {
    const fresh = await seedLessonFile(t.db, org);
    const forgotten = await seedLessonFile(t.db, org, OLD);
    const never = { state: 'storing', contentType: null } as const;
    const broken = await seedLessonFile(t.db, org, { ...OLD, ...never });
    const arriving = await seedLessonFile(t.db, org, { ...never, readyAt: null });
    expect(await swept(fresh, forgotten, broken, arriving)).toEqual([forgotten, broken]);
    // Not told that it is gone, the next sweep takes it again.
    expect(await swept(forgotten)).toEqual([forgotten]);
    await forgetLessonFiles(t.db, [fresh, forgotten]);
    expect(await rowOf(forgotten)).toBeUndefined();
    expect(await rowOf(fresh)).toMatchObject({ state: 'ready' });
  });

  it('leaves a file that a lesson or an archived library item names', async () => {
    const inCourse = await seedLessonFile(t.db, org, OLD);
    await seedInModules(t.db, org, [{ ...FILE_ITEM, fileId: inCourse }]);
    const inLibrary = await seedLessonFile(t.db, org, OLD);
    const item = await seedLibraryItem(t.db, org, { ...FILE_ITEM, fileId: inLibrary });
    await setLibraryItemArchived(t.db, unnamed(org), item, true);
    expect(await swept(inCourse, inLibrary)).toEqual([]);
  });

  it('takes it after the last lesson let it go, also one that people started', async () => {
    const fileId = await seedLessonFile(t.db, org, OLD);
    const {
      courseId,
      id: enrolmentId,
      items,
    } = await seedInModules(t.db, org, [{ ...FILE_ITEM, fileId }]);
    const second = await seedCourse(t.db, org, EMPTY);
    await save(second, [lesson(fileId)]);
    await t.db
      .insert(attempts)
      .values({ organisationId: org, enrolmentId, itemId: items[0], number: 2 });
    const link = { title: 'Link', description: null, content: LINK_CONTENT };
    expect(await save(courseId, [link])).toMatchObject({ status: 'saved' });
    const hidden = (await itemsOf(courseId)).find(({ id }) => id === items[0]);
    expect(hidden).toMatchObject({ kind: 'file', fileId, removedAt: expect.any(Date) });
    expect(await swept(fileId)).toEqual([]);
    expect(await save(second, [link], 1)).toMatchObject({ status: 'saved' });
    expect(await swept(fileId)).toEqual([]);
    expect(await expireRemovedLessons(t.db, courseId, second)).toEqual({ deleted: 1, released: 1 });
    expect((await itemsOf(courseId)).find(({ id }) => id === items[0])).toMatchObject({
      kind: 'file',
      fileId: null,
      removedAt: expect.any(Date),
    });
    // The day starts after release, however old the file is.
    expect(await swept(fileId)).toEqual([]);
    await aDayLater(fileId);
    expect(await swept(fileId)).toEqual([fileId]);
  });

  it('starts the day again for a file that was put in a lesson in between', async () => {
    const fileId = await seedLessonFile(t.db, org, { readyAt: OLD.readyAt });
    expect(await swept(fileId)).toEqual([]);
    expect(await rowOf(fileId)).toMatchObject({ unusedSince: expect.any(Date) });
    await aDayLater(fileId);
    const courseId = await seedCourse(t.db, org, EMPTY);
    await save(courseId, [lesson(fileId)]);
    expect(await swept(fileId)).toEqual([]);
    expect(await rowOf(fileId)).toMatchObject({ state: 'ready', unusedSince: null });
    const link = { title: 'Link', description: null, content: LINK_CONTENT };
    expect(await save(courseId, [link], 1)).toMatchObject({ status: 'saved' });
    expect(await swept(fileId)).toEqual([]);
    expect(await rowOf(fileId)).toMatchObject({ state: 'ready' });
    expect(await used()).toBe(1000);
  });

  it.each(['a course', 'the library'])(
    'starts the day again when no sweep saw that %s had it in between',
    async (place) => {
      const fileId = await seedLessonFile(t.db, org, OLD);
      const link = { title: 'Link', description: null, content: LINK_CONTENT };
      if (place === 'a course') {
        const courseId = await seedCourse(t.db, org, EMPTY);
        expect(await save(courseId, [lesson(fileId)])).toMatchObject({ status: 'saved' });
        expect(await save(courseId, [link], 1)).toMatchObject({ status: 'saved' });
        expect((await itemsOf(courseId)).find(({ removedAt }) => removedAt)).toMatchObject({
          fileId,
        });
        expect(await expireRemovedLessons(t.db, courseId)).toEqual({ deleted: 1, released: 0 });
      } else {
        const { id } = (await addLibraryItem(t.db, unnamed(org), {
          ...lesson(fileId),
          category: null,
          thumbnailUrl: null,
        } as Parameters<typeof addLibraryItem>[2])) as { id: string };
        await updateLibraryItem(t.db, unnamed(org), id, { content: LINK_CONTENT });
      }
      expect(await swept(fileId)).toEqual([]);
      await aDayLater(fileId);
      expect(await swept(fileId)).toEqual([fileId]);
    },
  );

  it('waits a day with an upload whose bytes may still appear in storage', async () => {
    const file = { fileName: 'a.pdf', byteSize: 10 };
    const { id } = await startLessonFile(t.db, unnamed(org), file);
    const why = { refused: false, mayAppear: true };
    expect(await dropLessonFile(t.db, unnamed(org), id, why)).toBe(true);
    expect(await used()).toBe(0);
    expect(await swept(id)).toEqual([]);
    expect(await rowOf(id)).toMatchObject({ state: 'deleting' });
    await aDayLater(id);
    expect(await swept(id)).toEqual([id]);
  });

  it('takes it after a package took the place of the lesson', async () => {
    const fileId = await seedLessonFile(t.db, org, { readyAt: OLD.readyAt });
    const { courseId, items } = await seedInModules(t.db, org, [{ ...FILE_ITEM, fileId }]);
    const target = { itemId: items[0] };
    const added = await addScormPackage(t.db, unnamed(org), newPackage(courseId, { target }));
    expect(added.status).toBe('added');
    expect(await itemsOf(courseId)).toMatchObject([{ kind: 'scorm', fileId: null }]);
    expect(await swept(fileId)).toEqual([]);
    await aDayLater(fileId);
    expect(await swept(fileId)).toEqual([fileId]);
  });

  it('takes files it did not try yet before those storage would not remove', async () => {
    await t.db.execute(sql`delete from lesson_files where state = 'deleting'`);
    const stuck = [];
    for (let at = 0; at < 3; at += 1) {
      stuck.push(await seedLessonFile(t.db, org, { ...OLD, state: 'deleting' }));
    }
    const later = { ...OLD, createdAt: new Date(Date.now() - 1000) };
    const fresh = await seedLessonFile(t.db, org, later);
    const first = await claimLessonFileGarbage(t.db, 2);
    expect(first).toHaveLength(2);
    expect(first.map(({ id }) => id)).toContain(fresh);
    expect(await swept(...stuck)).toEqual(stuck);
  });

  it('leaves the files of a company that is closed', async () => {
    const fileId = await seedLessonFile(t.db, org, OLD);
    await t.db.execute(sql`update organisations set closed_at = now() where id = ${org}`);
    expect(await swept(fileId)).toEqual([]);
  });
});

describe('the file of a lesson, for a learner', () => {
  async function enrolled() {
    const fileId = await seedLessonFile(t.db, org);
    const seeded = await seedInModules(t.db, org, [{ ...FILE_ITEM, fileId }]);
    const { courseId, userId, items } = seeded;
    const asked = { organisationId: org, userId, courseId, itemId: items[0] };
    return { ...seeded, fileId, asked };
  }

  it('is there for someone who has the course', async () => {
    const { asked, fileId } = await enrolled();
    expect(await lessonFileFor(t.db, asked)).toEqual({
      id: fileId,
      storageKey: `lesson-files/${org}/${fileId}`,
      byteSize: 1000,
      contentType: 'application/pdf',
      fileName: 'Safety rules.pdf',
    });
  });

  type Asked = Awaited<ReturnType<typeof enrolled>>;
  const change = (table: string, set: string) => (id: string) =>
    t.db.execute(sql.raw(`update ${table} set ${set} where id = '${id}'`));

  it.each([
    ['their place was taken away', 'enrolments', 'removed_at = now()', ({ id }: Asked) => id],
    [
      'their access ended',
      'enrolments',
      "ends_at = now() - interval '1 second'",
      ({ id }: Asked) => id,
    ],
    [
      'the course is not published',
      'courses',
      'published = false',
      ({ asked }: Asked) => asked.courseId,
    ],
    [
      'their account is not active',
      'users',
      "status = 'deactivated', deactivated_at = now()",
      ({ asked }: Asked) => asked.userId,
    ],
    [
      'the lesson was removed',
      'course_items',
      'removed_at = now(), module_id = null',
      ({ asked }: Asked) => asked.itemId,
    ],
    ['the company is closed', 'organisations', 'closed_at = now()', () => org],
  ] as const)('is not there when %s', async (_, table, set, idOf) => {
    const seeded = await enrolled();
    await change(table, set)(idOf(seeded));
    expect(await lessonFileFor(t.db, seeded.asked)).toBeUndefined();
  });

  it('is not there for another company, person, course or lesson', async () => {
    const { asked } = await enrolled();
    const theirs = await enrolled();
    for (const wrong of [
      { organisationId: other },
      { userId: theirs.userId },
      { courseId: theirs.courseId },
      { itemId: theirs.asked.itemId },
    ]) {
      expect(await lessonFileFor(t.db, { ...asked, ...wrong })).toBeUndefined();
    }
  });
});
