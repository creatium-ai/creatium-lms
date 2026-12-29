import { randomUUID } from 'node:crypto';
import { eq, inArray, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { seedCourse, seedEnrolment, stored } from '../../__tests__/course-seeds.js';
import { seedItem, seedModule } from '../../__tests__/module-seeds.js';
import { PAGE_ITEM, seedPage } from '../../__tests__/page-seeds.js';
import { auditAbout, seedActor } from '../../__tests__/people.js';
import { seedScormPackage } from '../../__tests__/scorm-seeds.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../__tests__/test-db.js';
import { seedCourseFile } from '../../__tests__/video-seeds.js';
import { type AuditActor } from '../../audit.js';
import { setCompanyClosed } from '../../companies/changes.js';
import { companyStorageBytes } from '../../company-storage.js';
import { sweepPages } from '../../lesson-pages/sweep.js';
import * as schema from '../../schema.js';
import { type Database } from '../../sign-in.js';
import { claimVideoGarbage } from '../../videos/sweep.js';
import { updateCourse } from '../authoring.js';
import { deleteCourse } from '../delete.js';
import { deleteCourseForGood, deleteOldCourses, type OldCourse } from '../delete-for-good.js';
import { NO_CONTENT } from '../content-values.js';
import { packageLeftoversOf } from '../package-leftovers.js';
import { restoreCourse } from '../restore.js';

const { courses, enrolments, lessonPages, lessonPictures, organisations } = schema;

let t: OpenTestDb;
let org: string;
let author: AuditActor;
let failed: OldCourse[];

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());
beforeEach(async () => {
  org = await seedOrganisation(t.db);
  author = await seedActor(t.db, org, 'author');
  failed = [];
});

const goneForGood = async (id: string) =>
  (await auditAbout(t.db, id)).filter(({ action }) => action === 'course.deleted_for_good').length;
const isThere = async (id: string) => (await t.db.$count(courses, eq(courses.id, id))) === 1;
/** A course that was deleted so many days ago. */
async function deletedCourse(days: number, title = 'Old'): Promise<string> {
  const id = await seedCourse(t.db, org, { title });
  await deleteCourse(t.db, author, id);
  await ago(id, days);
  return id;
}
const ago = (id: string, days: number) =>
  t.db
    .update(courses)
    .set({ deletedAt: sql`now() - make_interval(days => ${days}) - interval '1 minute'` })
    .where(eq(courses.id, id));
/** Deletes it now, as someone who sees the deletion there is. */
const deleteNow = async (id: string, actor = author, seen?: string) =>
  deleteCourseForGood(t.db, actor, id, seen ?? (await stored.deletion(t.db, id)));
const cleanUp = (limit?: number) => deleteOldCourses(t.db, (course) => failed.push(course), limit);
/** Does this while no course named "Stuck" can be deleted. */
async function whileStuck(run: () => Promise<void>): Promise<void> {
  await t.db.execute(sql`create or replace function stuck() returns trigger language plpgsql as $$
    begin if old.title = 'Stuck' then raise 'stuck'; end if; return old; end $$`);
  await t.db.execute(
    sql`create trigger stuck before delete on courses for each row execute function stuck()`,
  );
  try {
    await run();
  } finally {
    await t.db.execute(sql`drop trigger stuck on courses`);
  }
}

describe('deleting now', () => {
  it('takes a deleted course for good, and says who did', async () => {
    const id = await deletedCourse(0, 'Fire safety');
    expect(await deleteNow(id)).toBe('deleted');
    expect(await isThere(id)).toBe(false);
    expect((await auditAbout(t.db, id)).at(-1)).toMatchObject({
      action: 'course.deleted_for_good',
      actorId: author.id,
      details: { name: 'Fire safety' },
    });
    expect(await deleteNow(id)).toBe('not_found');
  });

  it('does not find a course that was never deleted, or one of others', async () => {
    const id = await seedCourse(t.db, org);
    expect(await deleteNow(id)).toBe('not_found');
    const stranger = await seedActor(t.db, await seedOrganisation(t.db), 'author');
    await deleteCourse(t.db, author, id);
    expect(await deleteNow(id, stranger)).toBe('not_found');
    expect(await isThere(id)).toBe(true);
  });

  it('keeps a course that was restored, changed and deleted again since it was seen', async () => {
    const id = await deletedCourse(0, 'Original');
    const seen = await stored.deletion(t.db, id);
    await restoreCourse(t.db, author, id);
    await updateCourse(t.db, author, id, { title: 'Edited' });
    await deleteCourse(t.db, author, id);

    expect(await deleteNow(id, author, seen)).toBe('deleted_again');
    expect(await stored.course(t.db, id)).toMatchObject({ title: 'Edited' });
    expect(await goneForGood(id)).toBe(0);

    expect(await deleteNow(id)).toBe('deleted');
    expect(await goneForGood(id)).toBe(1);
    // Someone who gets no answer asks again.
    expect(await deleteNow(id, author, seen)).toBe('not_found');
    expect(await goneForGood(id)).toBe(1);
  });

  it('comes back only as the deletion that was seen, when that is said', async () => {
    const id = await deletedCourse(0, 'Original');
    const seen = await stored.deletion(t.db, id);
    await restoreCourse(t.db, author, id, seen);
    await updateCourse(t.db, author, id, { title: 'Edited' });
    await deleteCourse(t.db, author, id);
    const before = await stored.course(t.db, id);

    expect(await restoreCourse(t.db, author, id, seen)).toEqual({ status: 'deleted_again' });
    expect(await stored.course(t.db, id)).toEqual(before);

    const now = await stored.deletion(t.db, id);
    const back = await restoreCourse(t.db, author, id, now);
    expect(back).toMatchObject({ status: 'restored', course: { title: 'Edited' } });
    // Someone who gets no answer asks again.
    expect(await restoreCourse(t.db, author, id, now)).toEqual({ status: 'not_found' });
  });

  it('knows two deletions apart that are a millionth of a second from each other', async () => {
    const id = await deletedCourse(0);
    const at = (micros: string) =>
      t.db
        .update(courses)
        .set({ deletedAt: sql`${`2026-03-01T10:00:00.123${micros}Z`}::timestamptz` })
        .where(eq(courses.id, id));
    await at('456');
    const seen = await stored.deletion(t.db, id);
    await at('457');
    expect(await deleteNow(id, author, seen)).toBe('deleted_again');
    expect(await deleteNow(id)).toBe('deleted');
  });

  it('keeps one that a server from before enrolled someone in', async () => {
    const id = await deletedCourse(0);
    const { userId } = await seedEnrolment(t.db, org);
    await t.db.insert(enrolments).values({ organisationId: org, userId, courseId: id });
    expect(await deleteNow(id)).toBe('has_enrolments');
    await ago(id, 31);
    expect(await cleanUp()).toBe(0);
    expect(failed).toEqual([]);
    expect(await isThere(id)).toBe(true);
  });
});

describe('the clean-up', () => {
  it('takes what was deleted a month ago, by nobody, and nothing younger', async () => {
    const [old, young] = [await deletedCourse(30), await deletedCourse(29)];
    expect(await cleanUp()).toBe(1);
    expect([await isThere(old), await isThere(young)]).toEqual([false, true]);
    expect((await auditAbout(t.db, old)).at(-1)).toMatchObject({
      action: 'course.deleted_for_good',
      actorId: null,
    });
  });

  it('keeps what a closed company deleted', async () => {
    const id = await deletedCourse(31);
    const close = (closedAt: Date | null) =>
      t.db.update(organisations).set({ closedAt }).where(eq(organisations.id, org));
    await close(new Date());
    expect(await cleanUp()).toBe(0);
    expect(await isThere(id)).toBe(true);
    await close(null);
    expect(await cleanUp()).toBe(1);
  });

  it('leaves what is over the bound of one run to the next, the oldest first', async () => {
    const ids = [await deletedCourse(33), await deletedCourse(32), await deletedCourse(31)];
    expect(await cleanUp(2)).toBe(2);
    expect(await Promise.all(ids.map(isThere))).toEqual([false, false, true]);
    expect(await cleanUp(2)).toBe(1);
  });

  it('goes on after a course that fails, and names that one', async () => {
    const [bad, good] = [await deletedCourse(32, 'Stuck'), await deletedCourse(31)];
    await whileStuck(async () => expect(await cleanUp()).toBe(1));
    expect(failed).toEqual([{ courseId: bad, organisationId: org }]);
    expect([await isThere(bad), await isThere(good)]).toEqual([true, false]);
    expect(await cleanUp()).toBe(1);
  });

  it.each([
    ['on days of their own', [40, 39, 38]],
    ['at the same moment', [40, 40, 40]],
  ])('gets past more that fail than one run takes, deleted %s', async (_, days) => {
    const bad: string[] = [];
    for (const day of days) {
      bad.push(await deletedCourse(day, 'Stuck'));
    }
    if (new Set(days).size === 1) {
      const at = sql`now() - interval '40 days'`;
      await t.db.update(courses).set({ deletedAt: at }).where(inArray(courses.id, bad));
    }
    const good = [await deletedCourse(33), await deletedCourse(32), await deletedCourse(31)];
    const names = () => failed.map(({ courseId }) => courseId).sort();
    await whileStuck(async () => {
      expect(await cleanUp(2)).toBe(2);
      expect(await Promise.all(good.map(isThere))).toEqual([false, false, true]);
      expect(names()).toEqual([...bad].sort());
      failed = [];
      expect(await cleanUp(2)).toBe(1);
      expect(names()).toEqual([...bad].sort());
    });
    expect(await Promise.all(good.map(isThere))).toEqual([false, false, false]);
    expect(await cleanUp()).toBe(3);
  });
});

describe('a course that changes after the clean-up found it', () => {
  /** The database, where `change` is made once the clean-up has its list and before it deletes. */
  const changedIn = (change: () => Promise<unknown>): Database =>
    new Proxy(t.db as Database, {
      get: (db, key) =>
        key === 'transaction'
          ? async (run: Parameters<Database['transaction']>[0]) => {
              await change();
              return db.transaction(run);
            }
          : (Reflect.get(db, key) as unknown),
    });
  const cleanUpAsChanged = (change: () => Promise<unknown>) =>
    deleteOldCourses(changedIn(change), (course) => failed.push(course));

  it('has its 30 days again when it was restored and deleted once more', async () => {
    const id = await deletedCourse(31);
    const gone = await cleanUpAsChanged(async () => {
      await restoreCourse(t.db, author, id);
      await deleteCourse(t.db, author, id);
    });
    expect([gone, failed, await isThere(id)]).toEqual([0, [], true]);
    expect((await restoreCourse(t.db, author, id)).status).toBe('restored');
  });

  it('stays when its company was closed', async () => {
    const id = await deletedCourse(31);
    const slug = randomUUID();
    await t.db.update(organisations).set({ slug }).where(eq(organisations.id, org));
    const gone = await cleanUpAsChanged(async () => {
      expect(await setCompanyClosed(t.db, slug, true)).toBe('changed');
    });
    expect([gone, failed, await isThere(id)]).toEqual([0, [], true]);
    await setCompanyClosed(t.db, slug, false);
    expect((await restoreCourse(t.db, author, id)).status).toBe('restored');
  });

  it('stays when a server from before enrolled someone in it', async () => {
    const id = await deletedCourse(31);
    const { userId } = await seedEnrolment(t.db, org);
    const gone = await cleanUpAsChanged(() =>
      t.db.insert(enrolments).values({ organisationId: org, userId, courseId: id }),
    );
    expect([gone, failed, await isThere(id)]).toEqual([0, [], true]);
  });
});

describe('the files of a deleted course', () => {
  async function withFiles() {
    const [packaged, filmed, written] = [
      await seedCourse(t.db, org),
      await seedCourse(t.db, org, { published: false }),
      await seedCourse(t.db, org, { ...NO_CONTENT, published: false }),
    ];
    const { storagePrefix } = await seedScormPackage(t.db, org, packaged);
    const { id: videoId } = await seedCourseFile(t.db, org, filmed);
    const { pageId, pictureId } = await seedPage(t.db, org);
    const module = await seedModule(t.db, { organisationId: org, courseId: written });
    await seedItem(t.db, module, 0, { ...PAGE_ITEM, pageId });
    const old = sql`now() - interval '60 days'`;
    await t.db.update(lessonPages).set({ updatedAt: old }).where(eq(lessonPages.id, pageId));
    const isIt = eq(lessonPictures.id, pictureId);
    await t.db.update(lessonPictures).set({ createdAt: old }).where(isIt);
    return { ids: [packaged, filmed, written], storagePrefix, videoId, pageId, pictureId };
  }
  /** What each of the sweeps would take now. */
  async function swept({ storagePrefix, videoId }: Awaited<ReturnType<typeof withFiles>>) {
    const packages = await packageLeftoversOf(t.db, 1000);
    const garbage = await claimVideoGarbage(t.db, 1000);
    return {
      package: packages.some((one) => one.storagePrefix === storagePrefix),
      video: garbage.some(({ id }) => id === videoId),
      pages: await sweepPages(t.db),
    };
  }
  const usedBytes = async () =>
    (
      await t.db
        .select({ used: companyStorageBytes })
        .from(organisations)
        .where(eq(organisations.id, org))
    )[0].used;

  it('stay, and count, until it goes for good; then the sweeps take them', async () => {
    const files = await withFiles();
    const used = await usedBytes();
    expect(used).toBeGreaterThan(0);
    for (const id of files.ids) {
      expect(await deleteCourse(t.db, author, id)).toBe('deleted');
      await ago(id, 29);
    }
    await cleanUp();
    expect(await swept(files)).toEqual({
      package: false,
      video: false,
      pages: { pages: 0, pictures: 0 },
    });
    expect(await usedBytes()).toBe(used);

    await Promise.all(files.ids.map((id) => ago(id, 30)));
    expect(await cleanUp()).toBe(3);
    expect(await swept(files)).toEqual({
      package: true,
      video: true,
      pages: { pages: 1, pictures: 1 },
    });
    expect(await usedBytes()).toBe(0);
    const left = await t.db.select().from(courses).where(inArray(courses.id, files.ids));
    expect(left).toEqual([]);
  });
});
