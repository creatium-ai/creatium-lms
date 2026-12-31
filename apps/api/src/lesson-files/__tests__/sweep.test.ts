import { Readable } from 'node:stream';
import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { schema } from '@open-lms/db';
import {
  DAYS_AGO,
  FILE_ITEM,
  openTestDb,
  seedLessonFile,
  seedLibraryItem,
  seedOrganisation,
  type OpenTestDb,
} from '@open-lms/db/testing';
import { type LogEntry } from '../../http/request-context.js';
import { memoryMediaStore } from '../../storage/memory-multipart.js';
import { sweepLessonFiles } from '../sweep.js';

const { lessonFiles, libraryItems, organisations } = schema;

let t: OpenTestDb;
let org: string;
let store: ReturnType<typeof memoryMediaStore>;
let lines: LogEntry[];

beforeAll(async () => {
  t = await openTestDb();
});
beforeEach(async () => {
  await t.db.delete(libraryItems);
  await t.db.delete(lessonFiles);
  org = await seedOrganisation(t.db);
  store = memoryMediaStore();
  lines = [];
});
afterEach(() => vi.restoreAllMocks());
afterAll(() => t.close());

const sweep = () => sweepLessonFiles(t.db, store, (line) => lines.push(line));
const rows = async () => (await t.db.select().from(lessonFiles)).map(({ id }) => id);

/** A file that nothing named for more than a day, with its bytes in storage. */
async function forgotten(organisationId = org) {
  const id = await seedLessonFile(t.db, organisationId);
  await t.db
    .update(lessonFiles)
    .set({ createdAt: DAYS_AGO, readyAt: DAYS_AGO, unusedSince: DAYS_AGO })
    .where(eq(lessonFiles.id, id));
  const key = `lesson-files/${organisationId}/${id}`;
  await store.put(key, Readable.from(['x']), { length: 1, contentType: 'application/pdf' });
  return { id, key };
}

it('removes a file nothing names, and leaves one that is in use', async () => {
  const gone = await forgotten();
  const used = await forgotten();
  await seedLibraryItem(t.db, org, { ...FILE_ITEM, fileId: used.id });
  expect(await sweep()).toEqual({ succeeded: 1, failed: 0 });
  expect(store.keys()).toEqual([used.key]);
  expect(await rows()).toEqual([used.id]);
  expect(gone.id).not.toBe(used.id);
  expect(lines).toEqual([{ level: 'info', msg: 'unused lesson files removed', files: 1 }]);
});

it('removes only the very place of a file', async () => {
  const { key } = await forgotten();
  const longer = `${key}0/clip.mp4`;
  await store.put(longer, Readable.from(['x']), { length: 1, contentType: 'video/mp4' });
  await sweep();
  expect(store.keys()).toEqual([longer]);
});

it('keeps the row of a file storage would not remove, for the next sweep', async () => {
  const { id, key } = await forgotten();
  const another = await forgotten();
  const actualRemove = store.delete.bind(store);
  const refusing = vi
    .spyOn(store, 'delete')
    .mockImplementation((which) =>
      which === key ? Promise.reject(new Error('down')) : actualRemove(which),
    );
  expect(await sweep()).toEqual({ succeeded: 1, failed: 1 });
  expect([store.keys(), await rows()]).toEqual([[key], [id]]);
  expect(store.keys()).not.toContain(another.key);
  expect(lines).toContainEqual(
    expect.objectContaining({ level: 'error', msg: 'lesson file not removed', fileId: id }),
  );
  refusing.mockRestore();
  await sweep();
  expect([store.keys(), await rows()]).toEqual([[], []]);
});

it('stops for a company that closes in between, without a word', async () => {
  const first = await forgotten();
  const second = await forgotten();
  const { delete: remove } = store;
  vi.spyOn(store, 'delete').mockImplementation(async (key) => {
    await remove(key);
    await t.db.update(organisations).set({ closedAt: new Date() }).where(eq(organisations.id, org));
  });
  await sweep();
  expect(store.keys()).toHaveLength(1);
  expect((await rows()).sort()).toEqual([first.id, second.id].sort());
  expect(lines.filter(({ level }) => level === 'error')).toEqual([]);
});
