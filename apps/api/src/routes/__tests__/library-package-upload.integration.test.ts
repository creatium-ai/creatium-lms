import { asc, eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { companyStorageBytes, schema } from '@open-lms/db';
import {
  MiB,
  openTestDb,
  seedCourse,
  seedOrganisation,
  seedScormPackage,
  type OpenTestDb,
} from '@open-lms/db/testing';
import { createApp } from '../../app.js';
import { localRequest } from '../../__tests__/local-request.js';
import { seedPrincipal } from '../../__tests__/people.js';
import { signedInAs, testApp } from '../../__tests__/test-app.js';
import type { Principal } from '../../auth/principal.js';
import { cmi5Zip, courseXml } from '../../cmi5/__tests__/cmi5-world.js';
import { packageZip, SETTINGS } from '../../scorm/__tests__/player-world.js';
import { registerLibraryPackageUploadRoute } from '../library-package-upload.js';
import { DEFAULT_LIMITS } from '../../scorm/package/limits.js';
import { manifest12, manifest2004, SECOND_SCO } from '../../scorm/package/__tests__/packages.js';
import { memoryStore, type MemoryStore } from '../../storage/memory-store.js';
import { interruptedZipPost } from './interrupted-zip-post.js';

const PATH = '/library-items/packages';
const { libraryItems, scormPackages, cmi5Packages, packageLeftovers } = schema;
const multiScorm = (second = SECOND_SCO) =>
  packageZip([{ name: 'two.html', data: 'Second SCO' }], manifest12('index.html', second));

let world: OpenTestDb;
let org: string;
let author: Principal;
let store: MemoryStore;

beforeAll(async () => {
  world = await openTestDb();
});
beforeEach(async () => {
  org = await seedOrganisation(world.db);
  author = await seedPrincipal(world, org, 'author');
  store = memoryStore();
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});
afterAll(() => world.close());

const withRoute = (principal = author, media: MemoryStore | undefined = store) =>
  testApp(
    (api) => registerLibraryPackageUploadRoute(api, () => world.db, media),
    signedInAs(principal),
  ).app;

const upload = (
  kind: string,
  bytes: Buffer,
  {
    app = withRoute(),
    key = crypto.randomUUID(),
    length,
  }: { app?: ReturnType<typeof testApp>['app']; key?: string; length?: number } = {},
) =>
  localRequest(app, 'post', `${PATH}/${kind}?key=${key}`, bytes, {
    'content-type': 'application/zip',
    'content-length': String(length ?? bytes.length),
  });

const inLibrary = () =>
  world.db.select().from(libraryItems).where(eq(libraryItems.organisationId, org));

async function nothingStored() {
  expect(await inLibrary()).toEqual([]);
  expect(store.objects.size).toBe(0);
}

const uploadKinds = ['scorm', 'cmi5'] as const;
type UploadKind = (typeof uploadKinds)[number];

const zipFor = (kind: UploadKind) => (kind === 'scorm' ? multiScorm() : cmi5Zip());

async function savedUpload(kind: UploadKind) {
  const table = kind === 'scorm' ? scormPackages : cmi5Packages;
  const packages = await world.db
    .select()
    .from(table)
    .where(eq(table.organisationId, org))
    .orderBy(asc(table.id));
  const charge = await world.db
    .select({ used: companyStorageBytes })
    .from(schema.organisations)
    .where(eq(schema.organisations.id, org));
  return { items: await inLibrary(), packages, charge, objects: [...store.objects.keys()].sort() };
}

describe('library upload disconnects', () => {
  it.each(uploadKinds)(
    'does not store a partial %s ZIP and accepts the same key later',
    async (kind) => {
      const key = crypto.randomUUID();
      const zip = zipFor(kind);
      const { client, received, answered, lost } = await interruptedZipPost(
        withRoute(),
        `${PATH}/${kind}?key=${key}`,
        zip.length,
      );
      const first = zip.subarray(0, Math.floor(zip.length / 2));
      client.write(first);
      const endedEarly = () => 0;
      expect(
        await Promise.race([received, lost.then(endedEarly), answered.then(endedEarly)]),
      ).toBeGreaterThan(0);
      client.destroy();
      expect(await lost).toBe(true);
      expect(await answered).toBe(400);
      expect(await savedUpload(kind)).toEqual({
        items: [],
        packages: [],
        charge: [{ used: 0 }],
        objects: [],
      });

      const retry = await upload(kind, zip, { key });
      expect(retry.status).toBe(201);
      const saved = await savedUpload(kind);
      expect(saved.items).toMatchObject([{ id: expect.any(String), kind }]);
      expect(retry.body).toMatchObject({ id: saved.items[0].id });
      expect(saved.packages).toHaveLength(kind === 'scorm' ? 2 : 1);
      expect(new Set(saved.packages.map(({ storagePrefix }) => storagePrefix)).size).toBe(1);
      expect(saved.charge[0].used).toBeGreaterThan(0);
      expect(saved.objects.length).toBeGreaterThan(0);
    },
  );

  it.each(uploadKinds)('replays a committed %s upload after its response is lost', async (kind) => {
    const key = crypto.randomUUID();
    const zip = zipFor(kind);
    const { client, answered, lost } = await interruptedZipPost(
      withRoute(),
      `${PATH}/${kind}?key=${key}`,
      zip.length,
    );
    client.end(zip);
    expect(await answered).toBe(201);
    expect(await lost).toBe(true);
    const saved = await savedUpload(kind);
    expect(saved.items).toMatchObject([{ id: expect.any(String), kind }]);
    expect(saved.packages).toHaveLength(kind === 'scorm' ? 2 : 1);
    expect(saved.charge[0].used).toBeGreaterThan(0);
    expect(saved.objects.length).toBeGreaterThan(0);

    const retry = await upload(kind, zip, { key });
    expect(retry.status).toBe(201);
    expect(retry.body).toMatchObject({ id: saved.items[0].id, kind });
    expect(await savedUpload(kind)).toEqual(saved);
  });
});

describe('library package uploads', () => {
  it('does not expose the dormant route in the production app', async () => {
    const app = createApp({
      db: world.db,
      authenticate: signedInAs(author),
      scorm: { store, settings: SETTINGS },
    });
    expect((await upload('scorm', packageZip(), { app })).status).toBe(404);
    await nothingStored();
  });

  it('stores all SCORM lessons atomically against one holder and prefix', async () => {
    const result = await upload('scorm', multiScorm());
    expect(result).toMatchObject({
      status: 201,
      body: { id: expect.any(String), kind: 'scorm', title: 'Fire safety' },
    });
    const [item] = await inLibrary();
    expect(item).toMatchObject({ kind: 'scorm', title: 'Fire safety' });
    const rows = await world.db
      .select()
      .from(scormPackages)
      .where(eq(scormPackages.libraryItemId, item.id))
      .orderBy(asc(scormPackages.version));
    expect(rows.map(({ title }) => title)).toEqual(['Fire safety basics', 'Two']);
    expect(rows.map(({ courseId }) => courseId)).toEqual([null, null]);
    expect(new Set(rows.map(({ storagePrefix }) => storagePrefix)).size).toBe(1);
    expect(store.objects.size).toBe(rows[0].fileCount);
  });

  it('uses the SCORM 2004 package title and keeps separately named lessons', async () => {
    const second = '<item identifier="item2" identifierref="res1"><title>Again</title></item>';
    const xml = manifest2004().replace('</organization>', second + '</organization>');
    const result = await upload('scorm', packageZip([], xml));
    expect(result).toMatchObject({ status: 201, body: { title: 'Safety' } });
    const [item] = await inLibrary();
    expect(item.title).toBe('Safety');
    const rows = await world.db
      .select({ title: scormPackages.title })
      .from(scormPackages)
      .where(eq(scormPackages.libraryItemId, item.id))
      .orderBy(asc(scormPackages.version));
    expect(rows.map(({ title }) => title)).toEqual(['Ladders', 'Again']);
  });

  it('keeps the single lesson title and falls back to the first lesson without a package title', async () => {
    const single = await upload('scorm', packageZip());
    const untitled = manifest12('index.html', SECOND_SCO).replace(
      '<title>Fire safety</title>',
      '<title> </title>',
    );
    const multi = await upload(
      'scorm',
      packageZip([{ name: 'two.html', data: 'Second SCO' }], untitled),
    );
    for (const result of [single, multi]) {
      expect(result).toMatchObject({
        status: 201,
        body: { title: 'Fire safety basics' },
      });
    }
    expect((await inLibrary()).map(({ title }) => title)).toEqual([
      'Fire safety basics',
      'Fire safety basics',
    ]);
  });

  it('keeps SCORM manifest identifiers and prerequisite rules on the stored lessons', async () => {
    const rule = '<adlcp:prerequisites type="aicc_script">item1</adlcp:prerequisites>';
    const second = SECOND_SCO.replace('</item>', `${rule}</item>`);
    expect((await upload('scorm', multiScorm(second))).status).toBe(201);
    const [item] = await inLibrary();
    const lessons = await world.db
      .select({ order: scormPackages.lessonOrder })
      .from(scormPackages)
      .where(eq(scormPackages.libraryItemId, item.id))
      .orderBy(asc(scormPackages.version));
    expect(lessons.map(({ order }) => order)).toEqual([
      { identifier: 'item1' },
      { identifier: 'item2', rule: { id: 'item1' }, note: expect.stringContaining('Two') },
    ]);
  });

  it('stores the cmi5 course structure as one launchable and returns only the item metadata', async () => {
    const result = await upload('cmi5', cmi5Zip());
    expect(result).toMatchObject({
      status: 201,
      body: { id: expect.any(String), kind: 'cmi5', title: 'Ladder safety' },
    });
    const [item] = await inLibrary();
    const [row] = await world.db
      .select()
      .from(cmi5Packages)
      .where(eq(cmi5Packages.libraryItemId, item.id));
    expect(row).toMatchObject({ courseId: null, structure: { aus: [expect.any(Object)] } });
    expect(result.body).not.toHaveProperty('storagePrefix');
  });

  it.each(['scorm', 'cmi5'])('refuses %s when the package service is off', async (kind) => {
    const app = testApp(
      (api) => registerLibraryPackageUploadRoute(api, () => world.db),
      signedInAs(author),
    ).app;
    expect(await upload(kind, Buffer.alloc(0), { app })).toMatchObject({
      status: 503,
      body: { error: { code: 'content_unavailable' } },
    });
    await nothingStored();
  });

  it.each(['scorm', 'cmi5'])('refuses %s without course management permission', async (kind) => {
    const learner = await seedPrincipal(world, org);
    const app = withRoute(learner);
    expect(await upload(kind, Buffer.alloc(0), { app })).toMatchObject({
      status: 403,
      body: { error: { code: 'forbidden' } },
    });
    await nothingStored();
  });

  it('refuses malformed, unsupported or oversized packages before publishing a holder', async () => {
    expect(await upload('scorm', Buffer.from('not a zip'))).toMatchObject({
      status: 422,
      body: { error: { code: 'package_refused' } },
    });
    expect(await upload('cmi5', cmi5Zip(courseXml({}, {})))).toMatchObject({
      status: 422,
      body: { error: { code: 'package_refused' } },
    });
    expect(
      await upload('scorm', Buffer.alloc(0), { length: DEFAULT_LIMITS.maxUploadBytes + 1 }),
    ).toMatchObject({ status: 413, body: { error: { code: 'payload_too_large' } } });
    await nothingStored();
  });

  it('respects the shared company storage limit', async () => {
    vi.stubEnv('COMPANY_MAX_STORAGE_MB', '1');
    const course = await seedCourse(world.db, org, { published: false });
    await seedScormPackage(world.db, org, course, { totalBytes: MiB });
    expect(await upload('scorm', packageZip())).toMatchObject({
      status: 409,
      body: { error: { code: 'company_storage_limit' } },
    });
    await nothingStored();
  });

  it('cleans up partial storage writes on a failed package upload', async () => {
    const put = store.put.bind(store);
    vi.spyOn(store, 'put')
      .mockImplementationOnce(put)
      .mockRejectedValueOnce(new Error('Storage is unavailable'));
    expect(await upload('scorm', multiScorm())).toMatchObject({
      status: 500,
      body: { error: { code: 'internal' } },
    });
    await nothingStored();
  });

  it('reports that a previously uploaded package was archived and does not restore it on retry', async () => {
    const key = crypto.randomUUID();
    expect(await upload('scorm', packageZip(), { key })).toMatchObject({ status: 201 });
    const [item] = await inLibrary();
    const archivedAt = new Date('2026-12-28T10:00:00.000Z');
    await world.db.update(libraryItems).set({ archivedAt }).where(eq(libraryItems.id, item.id));
    const originalKeys = [...store.objects.keys()];

    expect(await upload('scorm', multiScorm(), { key })).toMatchObject({
      status: 201,
      body: { id: item.id, title: item.title, archivedAt: archivedAt.toISOString() },
    });
    expect(await inLibrary()).toMatchObject([{ id: item.id, archivedAt }]);
    expect([...store.objects.keys()]).toEqual(originalKeys);
  });

  it('keeps one holder and one charged prefix across a retry and refuses reuse for another kind', async () => {
    vi.stubEnv('COMPANY_MAX_STORAGE_MB', undefined);
    const key = crypto.randomUUID();
    const first = await upload('scorm', packageZip(), { key });
    expect(first.status).toBe(201);
    const keys = [...store.objects.keys()];
    const course = await seedCourse(world.db, org, { published: false });
    await seedScormPackage(world.db, org, course, { totalBytes: MiB });
    vi.stubEnv('COMPANY_MAX_STORAGE_MB', '1');
    const [charge] = await world.db
      .select({ used: companyStorageBytes })
      .from(schema.organisations)
      .where(eq(schema.organisations.id, org));
    expect(charge.used).toBeGreaterThan(MiB);
    expect(await upload('scorm', packageZip())).toMatchObject({
      status: 409,
      body: { error: { code: 'company_storage_limit' } },
    });

    const second = await upload('scorm', multiScorm(), { key });
    expect(second).toMatchObject({ status: 201, body: first.body });
    expect(await upload('cmi5', cmi5Zip(), { key })).toMatchObject({
      status: 409,
      body: { error: { code: 'conflict' } },
    });
    expect(await inLibrary()).toHaveLength(1);
    expect([...store.objects.keys()]).toEqual(keys);
    expect(
      await world.db
        .select()
        .from(packageLeftovers)
        .where(eq(packageLeftovers.organisationId, org)),
    ).toEqual([]);
  });
});
