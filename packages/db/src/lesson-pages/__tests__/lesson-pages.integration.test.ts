import { ENDED, setEnd } from '../../__tests__/access-end.js';
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { LINK_CONTENT } from '../../__tests__/course-seeds.js';
import { seedItem, seedModule } from '../../__tests__/module-seeds.js';
import { PAGE_ITEM, pageDoc, seedPage, seedPicture } from '../../__tests__/page-seeds.js';
import {
  openTestDb,
  seedOrganisation,
  seedPerson,
  type OpenTestDb,
} from '../../__tests__/test-db.js';
import * as schema from '../../schema.js';
import {
  addLessonPicture,
  addPage,
  findLessonPicture,
  findMyLessonPicture,
  findPage,
  savePage,
  sweepPages,
} from '../index.js';

const { lessonPages, lessonPictures } = schema;
let test: OpenTestDb;
let org: string;
let other: string;

beforeAll(async () => {
  test = await openTestDb();
  org = await seedOrganisation(test.db);
  other = await seedOrganisation(test.db);
});
afterAll(() => test.close());

const words = (text: string, pictureIds: string[] = []) => ({
  doc: pageDoc(text, pictureIds),
  pictureIds,
});

async function course(pageId: string, published: boolean) {
  const [row] = await test.db
    .insert(schema.courses)
    .values({ organisationId: org, title: 'Course', published, hasModules: true })
    .returning();
  const module = await seedModule(test.db, { organisationId: org, courseId: row.id });
  const itemId = await seedItem(test.db, module, 0, { ...PAGE_ITEM, pageId });
  return { courseId: row.id, itemId };
}

describe('saving a page', () => {
  it('keeps each save as the next revision', async () => {
    const added = await addPage(test.db, org, words('One'));
    if (added.status !== 'saved') {
      throw new Error(added.status);
    }
    const saved = await savePage(test.db, org, added.page, words('Two'));
    expect(saved).toEqual({ status: 'saved', page: { id: added.page.id, revision: 2 } });
    expect((await findPage(test.db, org, added.page.id))?.doc).toEqual(pageDoc('Two'));
    // Someone who still has the first one does not write over the second.
    expect(await savePage(test.db, org, added.page, words('Three'))).toEqual({ status: 'changed' });
  });

  it('leaves a page alone that learners are reading', async () => {
    const { pageId } = await seedPage(test.db, org);
    const { courseId } = await course(pageId, true);
    const write = () => savePage(test.db, org, { id: pageId, revision: 1 }, words('New'));
    expect(await write()).toEqual({ status: 'live' });
    await test.db
      .update(schema.courses)
      .set({ published: false })
      .where(eq(schema.courses.id, courseId));
    expect((await write()).status).toBe('saved');
  });

  it('answers another organisation as if the page were not there', async () => {
    const { pageId, pictureId } = await seedPage(test.db, org);
    expect(await findPage(test.db, other, pageId)).toBeUndefined();
    const at = { id: pageId, revision: 1 };
    expect(await savePage(test.db, other, at, words('Mine'))).toEqual({ status: 'not_found' });
    expect(await findLessonPicture(test.db, other, pictureId)).toBeUndefined();
    const taken = words('Theirs', [pictureId]);
    expect(await addPage(test.db, other, taken)).toEqual({ status: 'no_such_picture' });
  });

  it('is refused by the database for an item of another organisation', async () => {
    const { pageId } = await seedPage(test.db, other);
    await expect(course(pageId, false)).rejects.toThrow();
  });
});

describe('a picture in a lesson', () => {
  it('is shown to who has the course, and to nobody else', async () => {
    const { pageId, pictureId } = await seedPage(test.db, org);
    const { courseId, itemId } = await course(pageId, true);
    const [mine, stranger] = [await seedPerson(test.db, org), await seedPerson(test.db, org)];
    await test.db.insert(schema.enrolments).values({ organisationId: org, userId: mine, courseId });
    const ask = { organisationId: org, userId: mine, courseId, itemId, pictureId };
    expect((await findMyLessonPicture(test.db, ask))?.id).toBe(pictureId);
    expect(await findMyLessonPicture(test.db, { ...ask, userId: stranger })).toBeUndefined();
    await setEnd(test.db, ask, ENDED);
    expect(await findMyLessonPicture(test.db, ask)).toBeUndefined();
    await setEnd(test.db, ask, null);
    // One of the same company that is not in this lesson.
    const elsewhere = await seedPicture(test.db, org);
    expect(await findMyLessonPicture(test.db, { ...ask, pictureId: elsewhere })).toBeUndefined();
  });

  it('is kept with its bytes', async () => {
    const file = { contentType: 'image/webp', bytes: Buffer.from('picture') } as const;
    const id = await addLessonPicture(test.db, org, file);
    expect(await findLessonPicture(test.db, org, id)).toEqual({ id, ...file });
  });
});

describe('the sweep', () => {
  it('takes away what no lesson has had for a month', async () => {
    const old = sql`now() - interval '31 days'`;
    const [used, left] = [await seedPage(test.db, org), await seedPage(test.db, org)];
    await course(used.pageId, false);
    await test.db.update(lessonPages).set({ updatedAt: old });
    await test.db.update(lessonPictures).set({ createdAt: old });
    const fresh = await seedPage(test.db, org);
    await sweepPages(test.db);
    const pages = (await test.db.select().from(lessonPages)).map(({ id }) => id);
    const pictures = (await test.db.select().from(lessonPictures)).map(({ id }) => id);
    expect(pages).toEqual(expect.arrayContaining([used.pageId, fresh.pageId]));
    expect(pages).not.toContain(left.pageId);
    expect(pictures).toEqual(expect.arrayContaining([used.pictureId, fresh.pictureId]));
    expect(pictures).not.toContain(left.pictureId);
  });
});

it('is no whole course', async () => {
  const whole = { ...LINK_CONTENT, kind: 'page', contentUrl: null } as const;
  await expect(
    test.db.insert(schema.courses).values({ organisationId: org, title: 'Page', ...whole }),
  ).rejects.toThrow();
});
