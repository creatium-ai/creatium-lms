import { Readable } from 'node:stream';
import { setTimeout as sleep } from 'node:timers/promises';
import { eq, isNotNull } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  countMovedRows,
  finishMoveIn,
  readMovedPage,
  schema,
  startMoveIn,
  type MovedFile,
} from '@open-lms/db';
import { type OpenTestDb, storeLibraryPackage } from '@open-lms/db/testing';
import { memoryMediaStore, type MemoryMediaStore } from '../../storage/memory-multipart.js';
import { copyFiles } from '../copy-files.js';
import { copyRows, firstRows, type RowsPlace } from '../copy-rows.js';
import { oldLms, OldLmsTrouble, type OldLms } from '../old-lms.js';
import { bytesOf, PART, ROLE, twoLmses, type TwoLmses } from './two-lmses.js';

const { videos } = schema;
const { signal } = new AbortController();
const HOLDER_FILE = {
  path: 'Index.html',
  pathKey: 'index.html',
  size: 31,
  contentType: 'text/html',
};
const holderPrefix = (kind: 'scorm' | 'cmi5', organisationId: string) =>
  `${kind}/${organisationId}/move-library-probe/`;

async function seedLibraryHolders(db: OpenTestDb['db'], organisationId: string): Promise<void> {
  const actor = { organisationId, id: null, requestId: null };
  const title = 'Library holder';
  const files = [HOLDER_FILE];
  await storeLibraryPackage(db, actor, {
    kind: 'scorm',
    title,
    storagePrefix: holderPrefix('scorm', organisationId),
    files,
    entries: [{ title, scormVersion: '1.2', launchHref: 'Index.html', settings: {}, warnings: [] }],
  });
  await storeLibraryPackage(db, actor, {
    kind: 'cmi5',
    title,
    storagePrefix: holderPrefix('cmi5', organisationId),
    files,
    entries: [{ title, structure: { id: 'https://example.test/move-probe' }, warnings: [] }],
  });
}

let lmses: TwoLmses;
let from: OpenTestDb;
let to: OpenTestDb;
let id: string;
let key: string;
let files: MovedFile[];
let adminId: string;
let old: OldLms;
let store: MemoryMediaStore;
let waits: unknown[] = [];
const patience = { signal, onWait: (reason: unknown) => void waits.push(reason), firstWaitMs: 1 };

beforeAll(async () => {
  vi.stubEnv('MOVE_OUT', 'true');
  lmses = await twoLmses({ prepareSource: seedLibraryHolders });
  ({ from, to, id, key, files, adminId } = lmses);
  old = oldLms(lmses.origin, { allowThisMachine: true }, signal);
  await old.pause(key);
  const { rows } = await old.rows(key, 'organisations', null);
  expect(await startMoveIn(to.db, { adminId, company: rows[0] })).toBe('started');
});
afterAll(async () => {
  vi.unstubAllEnvs();
  await lmses.close();
});
beforeEach(() => {
  waits = [];
  store = memoryMediaStore();
});
afterEach(() => vi.restoreAllMocks());

const everyRow = async ({ db }: OpenTestDb, table: string) =>
  (await readMovedPage(db, id, table)).rows;

async function expectCopiedLibraryHolders() {
  const packageTables = [
    [schema.scormPackages, schema.scormPackageFiles],
    [schema.cmi5Packages, schema.cmi5PackageFiles],
  ] as const;
  for (const [packages, files] of packageTables) {
    const source = await from.db.select().from(packages).where(isNotNull(packages.libraryItemId));
    expect(source).toHaveLength(1);
    const [holder] = source;
    expect(holder.courseId).toBeNull();
    const libraryId = holder.libraryItemId;
    if (!libraryId) {
      throw new Error('The source package must be a library holder');
    }
    const [target] = await to.db.select().from(packages).where(eq(packages.id, holder.id));
    expect(target).toEqual(holder);
    const [libraryItem] = await to.db
      .select()
      .from(schema.libraryItems)
      .where(eq(schema.libraryItems.id, libraryId));
    expect(libraryItem.kind).toBe(holder.libraryKind);
    expect(await to.db.select().from(files).where(eq(files.packageId, holder.id))).toMatchObject([
      HOLDER_FILE,
    ]);
  }
}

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
    await expectCopiedLibraryHolders();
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
    for (const kind of ['scorm', 'cmi5'] as const) {
      const key = `${holderPrefix(kind, id)}${HOLDER_FILE.path}`;
      const holderFiles = files.filter((file) => file.key === key);
      expect(holderFiles).toHaveLength(1);
      expect(await whole(holderFiles[0])).toBe(true);
    }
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

  it.each(['small', 'large'])('gives up on a %s file that only drips in', async (which) => {
    const partBytes = which === 'large' ? PART : Number.MAX_SAFE_INTEGER;
    const file = files.find(({ of }) => of === 'video') as MovedFile;
    const real = old.file.bind(old);
    vi.spyOn(old, 'file').mockImplementation(async (sent, name, start) => {
      const answer = await real(sent, name, start);
      if (name.id !== file.id) {
        return answer;
      }
      answer.body.destroy();
      const drip = async function* () {
        for (;;) {
          await sleep(5);
          yield Buffer.from('x');
        }
      };
      return { ...answer, body: Readable.from(drip()) as typeof answer.body };
    });
    const copying = copyAll({ partBytes, slowMs: 500, stuckMs: 100 });
    await expect(copying).rejects.toMatchObject({ trouble: 'file_stuck', file: { id: file.id } });
    expect(await store.sizeOf(file.key)).toBeUndefined();
    expect(store.uploads.size).toBe(0);
  });

  it('refuses a file that would go outside the place of the company', async () => {
    const [{ id: videoId, storageKey }] = await to.db
      .select()
      .from(videos)
      .where(eq(videos.state, 'ready'));
    const other = id.replace(/^./, (c) => (c === '0' ? '1' : '0'));
    const places = [`videos/${other}/a`, `videos/${id}/../${other}/a`, 'a', `x/${id}/a`];
    // The place of another kind is cleaned up with that kind.
    const kinds = [`lesson-files/${id}/${videoId}0`, `scorm/${id}/a`, `cmi5/${id}/a`];
    for (const wrong of [...places, ...kinds]) {
      await to.db.update(videos).set({ storageKey: wrong }).where(eq(videos.id, videoId));
      await expect(copyAll()).rejects.toThrow('outside the place');
      expect(store.keys()).not.toContain(wrong);
    }
    await to.db.update(videos).set({ storageKey }).where(eq(videos.id, videoId));
  });

  it('stops at once at a file the old LMS has lost, and says which one', async () => {
    const file = files.find(({ size }) => size > 0) as MovedFile;
    const { of, id: lost, path, key: place, size: length, contentType } = file;
    await lmses.oldStore.deletePrefix(place);
    await expect(copyAll()).rejects.toMatchObject({
      trouble: 'file_missing',
      file: { of, id: lost, path },
    });
    expect(waits).toEqual([]);
    const again = { length, contentType };
    await lmses.oldStore.put(place, Readable.from([bytesOf(file)]), again);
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
    const end = {
      adminId,
      organisationId: id,
      role: ROLE,
      counts: await countMovedRows(from.db, id),
    };
    expect(await finishMoveIn(to.db, end)).toEqual({ status: 'finished' });
  });
});
