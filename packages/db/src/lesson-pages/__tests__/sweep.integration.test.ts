import { inArray, sql, type SQL } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { seedCourse, unnamed } from '../../__tests__/course-seeds.js';
import { openExplainedDb, type ExplainedDb } from '../../__tests__/explained-db.js';
import { seedLibraryItem } from '../../__tests__/library-seeds.js';
import { seedItem, seedModule } from '../../__tests__/module-seeds.js';
import { PAGE_ITEM, pageDoc, seedPicture } from '../../__tests__/page-seeds.js';
import { seedOrganisation } from '../../__tests__/test-db.js';
import { deleteCourse } from '../../courses/delete.js';
import { rowsOf } from '../../courses/raw.js';
import { courseItems, lessonPages, lessonPictures, organisations } from '../../schema.js';
import { addPage } from '../index.js';
import { sweepPages, unusedPictures } from '../sweep.js';

const DRAFT = { published: false, kind: null, contentUrl: null, completionRule: null } as const;

let t: ExplainedDb;
let org: string;
let other: string;

beforeAll(async () => {
  t = await openExplainedDb();
});
afterAll(() => t.close());
beforeEach(async () => {
  await t.db.delete(organisations);
  [org, other] = [await seedOrganisation(t.db), await seedOrganisation(t.db)];
});

/** What the sweep asked before: every page again for each picture. */
const ONE_BY_ONE = sql`select f.id::text as "id" from lesson_pictures f
  where f.created_at < now() - interval '30 days'
    and exists (select 1 from organisations o where o.id = f.organisation_id and o.closed_at is null)
    and not exists (
      select 1 from lesson_pages p
      where p.organisation_id = f.organisation_id and f.id = any(p.picture_ids))`;

const ids = async (asked: SQL) =>
  (await rowsOf<{ id: string }>(t.db, asked)).map(({ id }) => id).sort();
const makeOld = (hours: number) =>
  t.db.update(lessonPictures).set({ createdAt: sql`now() - make_interval(hours => ${hours})` });
const MONTH = 30 * 24;

/** A page with these pictures. It is as old as it can be without being swept itself. */
async function pageWith(organisationId: string, ...pictureIds: string[]): Promise<string> {
  const [row] = await t.db
    .insert(lessonPages)
    .values({ organisationId, doc: pageDoc('Words'), pictureIds })
    .returning();
  return row.id;
}

async function lessonWith(pictureId: string) {
  const courseId = await seedCourse(t.db, org, DRAFT);
  const module = await seedModule(t.db, { organisationId: org, courseId });
  const pageId = await pageWith(org, pictureId);
  await seedItem(t.db, module, 0, { ...PAGE_ITEM, pageId });
  return { courseId, pageId };
}

/** Where a picture can be, and whether the sweep takes it. */
const PLACES: Record<string, { isTaken: boolean; put: (id: string) => Promise<unknown> }> = {
  'in no page': { isTaken: true, put: async () => undefined },
  'in one page': { isTaken: false, put: lessonWith },
  'in two pages': {
    isTaken: false,
    put: async (id) => [await lessonWith(id), await lessonWith(id)],
  },
  'in a page beside others': {
    isTaken: false,
    put: async (id) => pageWith(org, await seedPicture(t.db, org), id),
  },
  'in a page that no lesson names yet': { isTaken: false, put: (id) => pageWith(org, id) },
  'in the library': {
    isTaken: false,
    put: async (id) =>
      seedLibraryItem(t.db, org, { ...PAGE_ITEM, pageId: await pageWith(org, id) }),
  },
  'in a deleted course, which can come back': {
    isTaken: false,
    put: async (id) => deleteCourse(t.db, unnamed(org), (await lessonWith(id)).courseId),
  },
  'in a lesson that was removed': {
    isTaken: false,
    put: async (id) => {
      const { pageId } = await lessonWith(id);
      const removed = { removedAt: new Date(), moduleId: null };
      await t.db
        .update(courseItems)
        .set(removed)
        .where(inArray(courseItems.pageId, [pageId]));
    },
  },
  'only in a page of another company': { isTaken: true, put: (id) => pageWith(other, id) },
  // The app writes no such list, but the column would take one. `not in` would then find nothing.
  'in no page, beside a list with a null': {
    isTaken: true,
    put: () =>
      t.db.execute(sql`insert into lesson_pages (organisation_id, doc, picture_ids)
        values (${org}, '{"type":"doc","content":[]}', array[null]::uuid[])`),
  },
};

describe.each(Object.entries(PLACES))('a picture %s', (_name, { isTaken, put }) => {
  it(`is ${isTaken ? 'taken away' : 'kept'}, as the sweep did before`, async () => {
    const id = await seedPicture(t.db, org);
    await put(id);
    await makeOld(MONTH + 1);
    const before = await ids(ONE_BY_ONE);

    expect(await ids(unusedPictures.held)).toEqual(before);
    expect((await sweepPages(t.db)).pictures).toBe(before.length);
    expect(await t.db.$count(lessonPictures, inArray(lessonPictures.id, [id]))).toBe(
      isTaken ? 0 : 1,
    );
  });
});

describe('the pictures that no page has', () => {
  it('are kept for a month, and in a closed company', async () => {
    await seedPicture(t.db, org);
    await makeOld(MONTH - 1);
    expect(await sweepPages(t.db)).toMatchObject({ pictures: 0 });

    await makeOld(MONTH + 1);
    await t.db.update(organisations).set({ closedAt: new Date() });
    expect(await sweepPages(t.db)).toMatchObject({ pictures: 0 });
    expect(await ids(ONE_BY_ONE)).toEqual([]);
  });

  it('are looked at again once they are held', async () => {
    const pictureIds = [await seedPicture(t.db, org), await seedPicture(t.db, org)];
    await makeOld(MONTH + 1);
    const held = await ids(unusedPictures.held);
    expect(held).toEqual([...pictureIds].sort());

    await addPage(t.db, org, { doc: pageDoc('New'), pictureIds: [pictureIds[0]] });
    expect(await ids(unusedPictures.remove(held))).toEqual([pictureIds[1]]);
  });

  it('are found without a look through all pages for each of them', async () => {
    const many = 300;
    await t.db.execute(sql`with added as (
        insert into lesson_pictures (organisation_id, content_type, bytes)
        select ${org}, 'image/png', '\\x01' from generate_series(1, ${many}) returning id)
      insert into lesson_pages (organisation_id, doc, picture_ids)
      select ${org}, '{"type":"doc","content":[]}', array[id] from added`);
    await makeOld(MONTH + 1);
    await t.db.execute(sql`analyze lesson_pictures, lesson_pages`);
    const all = (await t.db.select().from(lessonPictures)).map(({ id }) => id);

    // The form from before, so that this says what it is there to notice.
    expect((await t.workOf(ONE_BY_ONE)).thrownAway).toBeGreaterThan(many * 100);
    expect((await t.workOf(unusedPictures.held)).thrownAway).toBeLessThan(many * 4);
    expect((await t.workOf(unusedPictures.remove(all))).thrownAway).toBeLessThan(many * 4);
  });
});
