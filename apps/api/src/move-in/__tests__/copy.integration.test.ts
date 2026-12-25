import { createServer, type Server } from 'node:http';
import { type AddressInfo } from 'node:net';
import { Readable } from 'node:stream';
import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  bootstrapFirstAdmin,
  countMovedRows,
  finishMoveIn,
  readMovedFiles,
  readMovedPage,
  schema,
  startMoveIn,
  type MovedFile,
} from '@open-lms/db';
import { openTestDb, seedEveryTable, type OpenTestDb } from '@open-lms/db/testing';
import { loggedApp } from '../../__tests__/logged-app.js';
import { newLinkSecret } from '../../invites/link.js';
import { memoryMediaStore, type MemoryMediaStore } from '../../storage/memory-multipart.js';
import { copyFiles } from '../copy-files.js';
import { copyRows, firstRows, type RowsPlace } from '../copy-rows.js';
import { oldLms, OldLmsTrouble, type OldLms } from '../old-lms.js';

// Two whole LMSs, each with a database and a file store, and a real connection between them.

const { companyMoves, organisations, scormPackages, cmi5Packages, users, videos } = schema;
const EMAIL = 'first-admin@example.test';
const ROLE = 'it_admin';
const PART = 64;

let from: OpenTestDb;
let to: OpenTestDb;
let server: Server;
let old: OldLms;
let id: string;
let adminId: string;
let store: MemoryMediaStore;
const oldStore = memoryMediaStore();
const { value: key, hash: keyHash } = newLinkSecret();
const { signal } = new AbortController();
let waits: unknown[] = [];
const patience = { signal, onWait: (reason: unknown) => void waits.push(reason), firstWaitMs: 1 };

const bytesOf = ({ key: place, size }: MovedFile) =>
  Buffer.from(place.repeat(Math.ceil(size / place.length) + 1)).subarray(0, size);

/** Puts every file of the company where the LMS keeps them. Some are longer than one part. */
async function fillStore() {
  const { db } = from;
  for (const video of await db.select().from(videos).where(eq(videos.organisationId, id))) {
    const place = { storageKey: `videos/${id}/${video.id}`, byteSize: PART * 3 + 5 };
    await db.update(videos).set(place).where(eq(videos.id, video.id));
  }
  await db.update(scormPackages).set({ storagePrefix: `scorm/${id}/course/package/` });
  await db.update(cmi5Packages).set({ storagePrefix: `cmi5/${id}/course/package/` });
  const { files } = await readMovedFiles(db, id);
  for (const file of files) {
    const { size: length, contentType } = file;
    await oldStore.put(file.key, Readable.from([bytesOf(file)]), { length, contentType });
  }
  return files;
}

let files: MovedFile[];
beforeAll(async () => {
  vi.stubEnv('MOVE_OUT', 'true');
  [from, to] = [await openTestDb(), await openTestDb()];
  id = await seedEveryTable(from.db);
  files = await fillStore();
  const at = new Date();
  await from.db.update(organisations).set({ closedAt: at }).where(eq(organisations.id, id));
  await from.db
    .update(companyMoves)
    .set({ keyHash, connectedAt: at, pausedAt: at })
    .where(eq(companyMoves.organisationId, id));
  server = createServer(loggedApp({ db: from.db, media: oldStore }).app);
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const { port } = server.address() as AddressInfo;
  old = oldLms(`http://127.0.0.1:${port}`, { allowThisMachine: true }, signal);

  const first = { email: EMAIL, organisationName: 'New', role: ROLE, adminRoles: [ROLE] };
  await bootstrapFirstAdmin(to.db, first);
  const admin = { externalId: 'new-account', status: 'active' as const };
  [{ id: adminId }] = await to.db
    .update(users)
    .set(admin)
    .where(eq(users.email, EMAIL))
    .returning();
  const { rows } = await old.rows(key, 'organisations', null);
  expect(await startMoveIn(to.db, { adminId, company: rows[0] })).toBe('started');
});
afterAll(async () => {
  vi.unstubAllEnvs();
  server.closeAllConnections();
  await new Promise((done) => server.close(done));
  await Promise.all([from.close(), to.close()]);
});
beforeEach(() => {
  waits = [];
  store = memoryMediaStore();
});
afterEach(() => vi.restoreAllMocks());

const everyRow = async ({ db }: OpenTestDb, table: string) =>
  (await readMovedPage(db, id, table)).rows;

describe('copying a company from one LMS to another', () => {
  it('copies every row, also when it stopped half way', async () => {
    const places: (RowsPlace | null)[] = [];
    const copy = { db: to.db, old, key, organisationId: id, patience };
    const until = (stopAt: string) => (_tx: unknown, place: RowsPlace | null) => {
      if (place?.table === stopAt && place.step === 'write') {
        // The page before it goes with it: neither its rows nor the place are kept.
        throw new Error('the server went down');
      }
      places.push(place);
      return Promise.resolve();
    };
    await expect(copyRows({ ...copy, reached: until('courses') }, firstRows())).rejects.toThrow(
      'went down',
    );
    const place = places.at(-1) as RowsPlace;
    await copyRows({ ...copy, reached: until('nothing') }, place);
    expect(places.at(-1)).toBeNull();
    const counts = await countMovedRows(from.db, id);
    expect(await countMovedRows(to.db, id)).toEqual(counts);
    for (const table of Object.keys(counts)) {
      expect(await everyRow(to, table), table).toEqual(await everyRow(from, table));
    }
  });

  const copyAll = (changes = {}) => {
    const reached = () => Promise.resolve();
    const copy = { db: to.db, old, key, organisationId: id, store, patience, partBytes: PART };
    return copyFiles({ ...copy, reached, ...changes }, null);
  };
  const whole = async (file: MovedFile) => {
    const kept = await store.get(file.key);
    return Buffer.concat(await (kept as { body: Readable }).body.toArray()).equals(bytesOf(file));
  };

  it('copies every file, large ones in parts, and none of them twice', async () => {
    await copyAll();
    expect(store.keys().sort()).toEqual(files.map((file) => file.key).sort());
    for (const file of files) {
      expect(await whole(file), file.key).toBe(true);
    }
    expect(store.uploads.size).toBe(0);
    const asked = vi.spyOn(old, 'file');
    await copyAll();
    expect(asked).not.toHaveBeenCalled();
  });

  it('goes on with the rest of a file that broke off', async () => {
    const file = files.find(({ of }) => of === 'video') as MovedFile;
    const real = old.file.bind(old);
    const asked = vi.spyOn(old, 'file').mockImplementation(async (sent, name, start) => {
      const answer = await real(sent, name, start);
      if (name.id !== file.id || start) {
        return answer;
      }
      const bytes = await answer.body.toArray();
      // Two and a half parts, and then nothing.
      const half = Buffer.concat(bytes).subarray(0, PART * 2.5);
      const body = Readable.from([half]) as typeof answer.body;
      return { ...answer, body };
    });
    await copyAll();
    expect(await whole(file)).toBe(true);
    const starts = asked.mock.calls.filter(([, { id: of }]) => of === file.id).map((c) => c[2]);
    expect(starts).toEqual([0, PART * 2]);
    expect(waits).toHaveLength(1);
  });

  it('refuses a file that would go outside the place of the company', async () => {
    const [{ id: videoId, storageKey }] = await to.db
      .select()
      .from(videos)
      .where(eq(videos.state, 'ready'));
    const other = id.replace(/^./, (c) => (c === '0' ? '1' : '0'));
    for (const wrong of [`videos/${other}/a`, `videos/${id}/../${other}/a`, 'a', `x/${id}/a`]) {
      await to.db.update(videos).set({ storageKey: wrong }).where(eq(videos.id, videoId));
      await expect(copyAll()).rejects.toThrow('outside the place');
      expect(store.keys()).not.toContain(wrong);
    }
    await to.db.update(videos).set({ storageKey }).where(eq(videos.id, videoId));
  });

  it('stops at once at a file the old LMS has lost, and says which one', async () => {
    const file = files.find(({ size }) => size > 0) as MovedFile;
    const { of, id: lost, path, key: place, size: length, contentType } = file;
    await oldStore.deletePrefix(place);
    await expect(copyAll()).rejects.toMatchObject({
      trouble: 'file_missing',
      file: { of, id: lost, path },
    });
    expect(waits).toEqual([]);
    await oldStore.put(place, Readable.from([bytesOf(file)]), { length, contentType });
  });

  it('gives up on a file that storage here never takes, small or large', async () => {
    for (const method of ['put', 'putPart'] as const) {
      const full = { ...store, [method]: () => Promise.reject(new Error('full')) };
      const copying = copyAll({ store: full, stuckMs: 20 });
      await expect(copying).rejects.toMatchObject({ trouble: 'file_stuck' });
      expect(waits.length).toBeGreaterThan(0);
    }
    expect(store.uploads.size).toBe(0);
  });

  it('does not take a large file for whole while storage misses a part of it', async () => {
    const short = { ...store, parts: () => Promise.resolve([]) };
    await expect(copyAll({ store: short })).rejects.toThrow('every part');
    expect(store.uploads.size).toBe(0);
  });

  it('refuses a file of another length than the one that was copied', async () => {
    vi.spyOn(old, 'file').mockResolvedValue({ body: Readable.from(['x']) as never, length: 1 });
    await expect(copyAll()).rejects.toMatchObject({ trouble: 'not_an_lms' });
  });

  it('leaves nothing half done in storage when the old LMS ends the move', async () => {
    vi.spyOn(old, 'file').mockRejectedValue(new OldLmsTrouble('gone'));
    await expect(copyAll()).rejects.toMatchObject({ trouble: 'gone' });
    expect(store.uploads.size).toBe(0);
    expect(store.keys()).toEqual([]);
  });

  it('opens with the admin as the person they were', async () => {
    const [person] = await to.db.select().from(users).where(eq(users.organisationId, id)).limit(1);
    await to.db.update(users).set({ email: EMAIL }).where(eq(users.id, person.id));
    await to.db
      .insert(schema.roleAssignments)
      .values({ organisationId: id, userId: person.id, role: ROLE })
      .onConflictDoNothing();
    const counts = await countMovedRows(to.db, id);
    const end = { adminId, organisationId: id, role: ROLE, counts };
    expect(await finishMoveIn(to.db, end)).toEqual({ status: 'finished' });
  });
});
