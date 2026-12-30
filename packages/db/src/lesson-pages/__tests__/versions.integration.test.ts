import { eq, isNotNull, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { atTime } from '../../__tests__/clock.js';
import { pageDoc, sampleBook, seedPage } from '../../__tests__/page-seeds.js';
import {
  openTestDb,
  seedOrganisation,
  seedPerson,
  type OpenTestDb,
} from '../../__tests__/test-db.js';
import { currentStorageBytes } from '../../company-storage.js';
import * as schema from '../../schema.js';
import {
  addPage,
  findPage,
  findPageVersion,
  pageVersions,
  savePage,
  sweepPages,
} from '../index.js';

const { lessonPages, lessonPageVersions, organisations, users } = schema;
let t: OpenTestDb;
let org: string;
let writer: string;
let other: string;
let id: string;

const words = (text: string) => ({ doc: pageDoc(text), pictureIds: [] });
const history = async () => (await pageVersions(t.db, org, id)) ?? [];
const read = (version: string) => findPageVersion(t.db, org, id, version);
const save = (revision: number, by = writer) =>
  savePage(t.db, org, { id, revision }, words(String(revision + 1)), by);

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());
beforeEach(async () => {
  await t.db.delete(organisations);
  org = await seedOrganisation(t.db);
  writer = await seedPerson(t.db, org, { displayName: 'Alice' });
  other = await seedPerson(t.db, org, { displayName: 'Rae' });
  const added = await addPage(t.db, org, words('1'), writer);
  if (added.status !== 'saved') {
    throw new Error(added.status);
  }
  id = added.page.id;
});

it('counts half an hour from the first save, keeping the last words of each writer', async () => {
  const at = (minute: number, revision: number, by = writer) =>
    atTime(t.db, `2030-01-01T00:${minute}:00Z`, () => save(revision, by));
  await t.db.update(lessonPageVersions).set({ writtenAt: new Date('2030-01-01T00:10:00Z') });
  await at(10, 1);
  await at(39, 2);
  expect(await history()).toHaveLength(0);
  await at(40, 3);
  await at(41, 4, other);
  await at(42, 5, writer);
  await atTime(t.db, '2030-01-01T00:43:00Z', async () => {
    const kept = await history();
    expect(kept.map(({ authorName }) => authorName)).toEqual(['Rae', 'Alice', 'Alice']);
    expect(kept[2].writtenAt).toBe('2030-01-01T00:39:00.000Z');
    expect(await Promise.all(kept.map((row) => read(row.id)))).toEqual(
      ['5', '4', '3'].map((n) => pageDoc(n)),
    );
  });
});

it('can keep the last words of the same session when replacing a draft', async () => {
  await save(1);
  const target = { id, revision: 2, keepPrevious: true };
  await savePage(t.db, org, target, words('Published'), writer);
  const kept = await history();
  expect(kept).toHaveLength(1);
  expect(await read(kept[0].id)).toEqual(pageDoc('2'));
  await save(3);
  expect(await history()).toEqual(kept);
});

it('keeps the words when a writer is deleted, without a name', async () => {
  await save(1, other);
  await t.db.delete(users).where(eq(users.id, writer));
  const [version] = await history();
  expect(version.authorName).toBeNull();
  expect(await read(version.id)).toEqual(pageDoc('1'));
});

it('starts with no history on an older page, and no guessed writer', async () => {
  id = (await seedPage(t.db, org)).pageId;
  expect(await pageVersions(t.db, org, id)).toEqual([]);
  await save(1);
  expect(await history()).toMatchObject([{ authorName: null }]);
});

const keptCount = () => t.db.$count(lessonPageVersions, isNotNull(lessonPageVersions.keptAt));

async function many() {
  await t.db.execute(sql`insert into lesson_page_versions
    (page_id, organisation_id, doc, written_at, kept_at)
    select ${id}, ${org}, '{"type":"doc","content":[]}', now() - n * interval '1 hour', now()
    from generate_series(1, 55) n`);
}

it('limits the list and prunes in the save transaction, without billing for text', async () => {
  const storage = () => t.db.select({ bytes: currentStorageBytes() }).from(organisations);
  const before = await storage();
  await many();
  const listed = await history();
  expect(listed).toHaveLength(50);
  await save(1, other);
  expect(await keptCount()).toBe(50);
  expect(await read(listed[49].id)).toBeUndefined();
  expect(await read((await history())[0].id)).toEqual(pageDoc('1'));
  expect(await storage()).toEqual(before);
});

async function expiredVersion() {
  await save(1, other);
  const [{ id: versionId }] = await history();
  await t.db
    .update(lessonPageVersions)
    .set({ keptAt: sql`now() - interval '91 days'` })
    .where(eq(lessonPageVersions.id, versionId));
  expect(await keptCount()).toBe(1);
  return versionId;
}

it('refuses to read an expired version by id before cleanup', async () => {
  expect(await read(await expiredVersion())).toBeUndefined();
});

it('refuses to restore an expired version by id before cleanup', async () => {
  const versionId = await expiredVersion();
  const page = { id, revision: 2 };
  const result = await savePage(t.db, org, page, {
    versionId,
    read: (doc) => ({ doc, pictureIds: [] }),
  });
  expect(result).toEqual({ status: 'not_found' });
});

it.each(['save', 'sweep'])('expires versions after 90 days on %s', async (how) => {
  await many();
  await t.db
    .update(lessonPageVersions)
    .set({ keptAt: sql`now() - interval '91 days'` })
    .where(isNotNull(lessonPageVersions.keptAt));
  expect(await history()).toEqual([]);
  if (how === 'save') {
    await save(1, other);
    expect(await keptCount()).toBe(1);
  } else {
    await sweepPages(t.db);
    expect(await keptCount()).toBe(0);
  }
});

it('sweeps excess versions only in open companies', async () => {
  await many();
  await t.db.update(organisations).set({ closedAt: new Date() });
  await sweepPages(t.db);
  expect(await keptCount()).toBe(55);
  await t.db.update(organisations).set({ closedAt: null });
  await sweepPages(t.db);
  expect(await keptCount()).toBe(50);
});

it.each([lessonPages, organisations])('cascades deletion to the whole history', async (table) => {
  await save(1, other);
  await t.db.delete(table);
  expect(await t.db.$count(lessonPageVersions)).toBe(0);
});

it('rolls the history back if writing the new document fails', async () => {
  await many();
  const before = await history();
  const tooLarge = words('x'.repeat(schema.MAX_STORED_PAGE));
  await expect(savePage(t.db, org, { id, revision: 1 }, tooLarge, other)).rejects.toThrow();
  expect(await history()).toEqual(before);
  expect(await keptCount()).toBe(55);
  expect(await save(1)).toMatchObject({ status: 'saved' });
  expect(await history()).toEqual(before);
});

it('rejects a version tied to a page in another company', async () => {
  const organisationId = await seedOrganisation(t.db);
  const version = { organisationId, pageId: id, doc: pageDoc('Wrong'), keptAt: new Date() };
  await expect(t.db.insert(lessonPageVersions).values(version)).rejects.toThrow();
});

it('puts no version from before a book over the book', async () => {
  const book = { doc: sampleBook(), pictureIds: [] };
  await savePage(t.db, org, { id, revision: 1 }, book, other);
  const [plain] = await history();
  const restore = { versionId: plain!.id, read: (doc: typeof book.doc) => ({ ...book, doc }) };
  expect(await savePage(t.db, org, { id, revision: 2 }, restore, writer)).toEqual({
    status: 'book',
  });
  expect(await findPage(t.db, org, id)).toMatchObject({ doc: book.doc, revision: 2 });
});
