import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedCourse, stored, unnamed } from '../../../__tests__/course-seeds.js';
import { pageDoc, seedPicture } from '../../../__tests__/page-seeds.js';
import { auditAbout, seedActor } from '../../../__tests__/people.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../../__tests__/test-db.js';
import {
  findPage,
  findPageVersion,
  pageVersions,
  savePage,
  sweepPages,
} from '../../../lesson-pages/index.js';
import { courseWikis, enrolments, lessonPages, organisations } from '../../../schema.js';
import { deleteCourse } from '../../delete.js';
import { deleteCourseForGood } from '../../delete-for-good.js';
import { restoreCourse } from '../../restore.js';
import { findCourseWiki, findMyWikiPicture, startCourseWiki } from '../index.js';
import { rights, wikiWorld } from './world.js';

let t: OpenTestDb;
beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());

const pagesOf = (organisationId: string) =>
  t.db.select().from(lessonPages).where(eq(lessonPages.organisationId, organisationId));

describe('starting the wiki of a course', () => {
  it('makes one empty page, however often it is asked for', async () => {
    const w = await wikiWorld(t.db);
    expect(await w.now()).toBeNull();
    const first = await w.start();
    expect(first.isEmpty).toBe(true);
    expect((await w.start(w.second)).pageId).toBe(first.pageId);
    expect(await pagesOf(w.organisationId)).toHaveLength(1);
    expect((await auditAbout(t.db, w.courseId)).map(({ action }) => action)).toEqual([
      'course.wiki_started',
    ]);
  });

  it('is for those who may change courses, and only those of their own company', async () => {
    const w = await wikiWorld(t.db);
    const manager = await seedActor(t.db, w.organisationId, 'manager');
    const elsewhere = await seedActor(t.db, await seedOrganisation(t.db), 'author');
    const start = async (actor: typeof manager) =>
      (await startCourseWiki(t.db, actor, rights, w.courseId)).status;
    expect(await start(manager)).toBe('not_allowed');
    expect(await start(elsewhere)).toBe('not_found');
    const { organisationId } = elsewhere;
    expect(await findCourseWiki(t.db, { organisationId, courseId: w.courseId })).toBeUndefined();
    expect(await w.now()).toBeNull();
  });
});

describe('writing it together', () => {
  it('keeps the first of two saves of one revision, and refuses the second', async () => {
    const w = await wikiWorld(t.db);
    const { pageId } = await w.start();
    expect(await w.write(pageId, 1, 'Refunds take 30 days')).toBe('saved');
    expect(await w.write(pageId, 1, 'Refunds take 14 days', w.second)).toBe('changed');
    expect((await w.readBy(w.userId))?.doc).toEqual(pageDoc('Refunds take 30 days'));
    // Once they saw it, theirs can go over it.
    expect(await w.write(pageId, 2, 'Refunds take 14 days', w.second)).toBe('saved');
    expect((await w.readBy(w.userId))?.doc).toEqual(pageDoc('Refunds take 14 days'));
  });
});

describe('its earlier versions', () => {
  it('come back as a new revision, and the ones in between stay', async () => {
    const w = await wikiWorld(t.db);
    const { pageId: id } = await w.start();
    // Two people in turn, so each save is a version of its own.
    await w.write(id, 1, 'One');
    await w.write(id, 2, 'Two', w.second);
    await w.write(id, 3, 'Three');
    const org = w.organisationId;
    const before = (await pageVersions(t.db, org, id)) ?? [];
    const wordsOf = (version: string) => findPageVersion(t.db, org, id, version);
    const first = before[1].id;
    expect(await wordsOf(first)).toEqual(pageDoc('One'));

    const restoreAt = (revision: number) =>
      savePage(
        t.db,
        org,
        { id, revision },
        { versionId: first, read: (doc) => ({ doc, pictureIds: [] }) },
        w.second.id,
      );
    expect((await restoreAt(3)).status).toBe('changed');
    expect(await restoreAt(4)).toEqual({ status: 'saved', page: { id, revision: 5 } });
    expect((await w.readBy(w.userId))?.doc).toEqual(pageDoc('One'));

    const after = (await pageVersions(t.db, org, id)) ?? [];
    expect(after.slice(1)).toEqual(before);
    expect(await wordsOf(after[0].id)).toEqual(pageDoc('Three'));
  });
});

describe('who can read it', () => {
  it('is whoever has the course, once something is written', async () => {
    const w = await wikiWorld(t.db);
    expect(await w.readBy(w.userId)).toBeNull();
    const { pageId } = await w.start();
    expect(await w.readBy(w.userId)).toBeNull();
    await w.write(pageId, 1, 'Words');
    expect(await w.readBy(w.userId)).toMatchObject({ doc: pageDoc('Words') });
    expect(await w.readBy(w.outsider)).toBeUndefined();
    expect(await w.readBy(w.author.id)).toBeUndefined();
  });

  it('is nobody once the course is a draft or their access ended', async () => {
    const w = await wikiWorld(t.db);
    await w.write((await w.start()).pageId, 1, 'Words');
    await w.change({ published: false });
    expect(await w.readBy(w.userId)).toBeUndefined();
    await w.change({ published: true });
    await t.db
      .update(enrolments)
      .set({ endsAt: new Date(0) })
      .where(eq(enrolments.userId, w.userId));
    expect(await w.readBy(w.userId)).toBeUndefined();
  });

  it('gives them only a picture that is on the page now', async () => {
    const w = await wikiWorld(t.db);
    const { pageId } = await w.start();
    const [on, off] = [
      await seedPicture(t.db, w.organisationId),
      await seedPicture(t.db, w.organisationId),
    ];
    const page = { doc: pageDoc('See', [on]), pictureIds: [on] };
    await savePage(t.db, w.organisationId, { id: pageId, revision: 1 }, page, w.author.id);
    const read = async (pictureId: string, userId = w.userId) =>
      (
        await findMyWikiPicture(t.db, {
          organisationId: w.organisationId,
          courseId: w.courseId,
          userId,
          pictureId,
        })
      )?.id;
    expect(await read(on)).toBe(on);
    expect(await read(off)).toBeUndefined();
    expect(await read(on, w.outsider)).toBeUndefined();
  });
});

describe('the page of the wiki', () => {
  async function inEmptyCourse() {
    const w = await wikiWorld(t.db);
    const courseId = await seedCourse(t.db, w.organisationId, { title: 'Nobody is in it' });
    const result = await startCourseWiki(t.db, w.author, rights, courseId);
    const pageId = result.status === 'started' ? result.wiki.pageId : '';
    const isFound = async () => (await findPage(t.db, w.organisationId, pageId)) !== undefined;
    return { ...w, courseId, pageId, isFound };
  }

  it('goes with a deleted course, and comes back with it', async () => {
    const { organisationId, courseId, isFound } = await inEmptyCourse();
    expect(await deleteCourse(t.db, unnamed(organisationId), courseId)).toBe('deleted');
    expect(await isFound()).toBe(false);
    await restoreCourse(t.db, unnamed(organisationId), courseId);
    expect(await isFound()).toBe(true);
  });

  it('is out of reach once the course is deleted for good', async () => {
    const { organisationId, courseId, isFound } = await inEmptyCourse();
    const actor = unnamed(organisationId);
    await deleteCourse(t.db, actor, courseId);
    const deletion = await stored.deletion(t.db, courseId);
    expect(await deleteCourseForGood(t.db, actor, courseId, deletion)).toBe('deleted');
    expect(await isFound()).toBe(false);
    const left = await t.db.select().from(courseWikis).where(eq(courseWikis.courseId, courseId));
    expect(left).toEqual([]);
  });

  it('is kept by the clean-up, however old it is', async () => {
    const { pageId, isFound } = await inEmptyCourse();
    await t.db
      .update(lessonPages)
      .set({ updatedAt: sql`now() - interval '90 days'` })
      .where(eq(lessonPages.id, pageId));
    await sweepPages(t.db);
    expect(await isFound()).toBe(true);
  });

  it('goes with its company', async () => {
    const { organisationId } = await inEmptyCourse();
    await t.db.delete(organisations).where(eq(organisations.id, organisationId));
    expect(await pagesOf(organisationId)).toEqual([]);
  });
});
