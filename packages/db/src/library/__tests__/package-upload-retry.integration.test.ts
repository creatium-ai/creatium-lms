import { randomUUID } from 'node:crypto';
import { count, eq } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { openRealPostgres } from '../../__tests__/real-postgres.js';
import { openTestDb, seedOrganisation, seedPerson, type TestDb } from '../../__tests__/test-db.js';
import { companyStorageBytes } from '../../company-storage.js';
import {
  auditEvents,
  libraryItems,
  organisations,
  scormPackageFiles,
  scormPackages,
} from '../../schema.js';
import type { Database } from '../../sign-in.js';
import {
  findLibraryPackageUpload,
  storeLibraryPackage,
  type LibraryUpload,
} from '../store-package.js';

let db: Database;
let close: () => Promise<void>;

beforeAll(async () => {
  const url = process.env.TEST_POSTGRES_URL;
  const fixture = url ? await openRealPostgres(url, 'library_upload_retry') : await openTestDb();
  db = fixture.db as unknown as Database;
  close = () => fixture.close();
});
afterAll(() => close?.());

async function actorIn(organisationId?: string) {
  const testDb = db as unknown as TestDb;
  const org = organisationId ?? (await seedOrganisation(testDb));
  const id = await seedPerson(testDb, org, { status: 'active' });
  return { organisationId: org, id, requestId: null };
}

function upload(organisationId: string, title = 'Safety'): LibraryUpload {
  return {
    kind: 'scorm',
    title,
    storagePrefix: `scorm/${organisationId}/${randomUUID()}/`,
    files: [{ path: 'index.html', pathKey: 'index.html', size: 10, contentType: 'text/html' }],
    entries: [{ title: 'Safety', scormVersion: '1.2', launchHref: 'index.html', settings: {} }],
  };
}

it('stores one item, holder, file and audit for overlapping attempts', async () => {
  const actor = await actorIn();
  const key = randomUUID();
  const results = await Promise.all([
    storeLibraryPackage(db, actor, upload(actor.organisationId), key),
    storeLibraryPackage(db, actor, upload(actor.organisationId), key),
  ]);
  expect(results.map(({ kind }) => kind).sort()).toEqual(['replayed', 'stored']);
  const items = await db
    .select()
    .from(libraryItems)
    .where(eq(libraryItems.organisationId, actor.organisationId));
  expect(items).toHaveLength(1);
  const [item] = items;
  expect(results).toEqual(
    expect.arrayContaining([
      { kind: 'stored', item },
      { kind: 'replayed', item },
    ]),
  );

  const holders = await db
    .select()
    .from(scormPackages)
    .where(eq(scormPackages.libraryItemId, item.id));
  expect(holders).toHaveLength(1);
  const [holder] = holders;
  const [files] = await db
    .select({ total: count() })
    .from(scormPackageFiles)
    .where(eq(scormPackageFiles.packageId, holder.id));
  const [events] = await db
    .select({ total: count() })
    .from(auditEvents)
    .where(eq(auditEvents.targetId, item.id));
  expect(files.total).toBe(1);
  expect(events.total).toBe(1);
  const [usage] = await db
    .select({ bytes: companyStorageBytes })
    .from(organisations)
    .where(eq(organisations.id, actor.organisationId));
  expect(Number(usage.bytes)).toBe(10);
});

it('scopes the key by actor and organisation, rejects another kind and keeps first-write semantics', async () => {
  const actor = await actorIn();
  const coworker = await actorIn(actor.organisationId);
  const outsider = await actorIn();
  const key = randomUUID();
  const original = await storeLibraryPackage(db, actor, upload(actor.organisationId), key);
  expect(original.kind).toBe('stored');
  if (original.kind !== 'stored') {
    throw new Error('Upload was not stored');
  }
  expect(await findLibraryPackageUpload(db, actor, key)).toEqual(original.item);
  expect(await findLibraryPackageUpload(db, coworker, key)).toBeUndefined();
  expect(await findLibraryPackageUpload(db, outsider, key)).toBeUndefined();

  expect(
    await storeLibraryPackage(db, actor, upload(actor.organisationId, 'Changed title'), key),
  ).toEqual({ kind: 'replayed', item: original.item });
  const cmi5 = {
    ...upload(actor.organisationId),
    kind: 'cmi5',
    entries: [{ title: 'Safety', structure: { id: 'https://example.test/course' } }],
  } as const;
  expect(await storeLibraryPackage(db, actor, cmi5, key)).toEqual({ kind: 'conflict' });

  for (const other of [coworker, outsider]) {
    expect(await storeLibraryPackage(db, other, upload(other.organisationId), key)).toMatchObject({
      kind: 'stored',
      item: { addedBy: other.id, organisationId: other.organisationId },
    });
  }
});

it('replays the same cmi5 key even when a retry has a new upload prefix', async () => {
  const actor = await actorIn();
  const key = randomUUID();
  const uploadCmi5 = (): LibraryUpload => ({
    ...upload(actor.organisationId),
    kind: 'cmi5',
    storagePrefix: `cmi5/${actor.organisationId}/${randomUUID()}/`,
    entries: [{ title: 'Safety', structure: { id: 'https://example.test/course' } }],
  });
  const stored = await storeLibraryPackage(db, actor, uploadCmi5(), key);
  expect(stored.kind).toBe('stored');
  if (stored.kind !== 'stored') {
    throw new Error('cmi5 upload was not stored');
  }
  expect(await storeLibraryPackage(db, actor, uploadCmi5(), key)).toEqual({
    kind: 'replayed',
    item: stored.item,
  });
});

it.skipIf(!process.env.TEST_POSTGRES_URL)(
  'replays concurrent retries across every unique index on Postgres',
  async () => {
    const actor = await actorIn();
    for (let round = 0; round < 50; round++) {
      const key = randomUUID();
      const results = await Promise.all(
        Array.from({ length: 10 }, () =>
          storeLibraryPackage(db, actor, upload(actor.organisationId), key),
        ),
      );
      expect(results.filter((result) => result.kind === 'stored')).toHaveLength(1);
      expect(results.filter((result) => result.kind === 'replayed')).toHaveLength(9);
    }
  },
  60_000,
);

it('isolates a directory token from a person with the same ID and rejects changed ownership', async () => {
  const actor = await actorIn();
  const coworker = await actorIn(actor.organisationId);
  const key = randomUUID();
  const token = { ...actor, type: 'scim_token' } as const;
  const first = await storeLibraryPackage(db, actor, upload(actor.organisationId), key);
  if (first.kind !== 'stored') {
    throw new Error('Upload was not stored');
  }
  expect(await storeLibraryPackage(db, token, upload(actor.organisationId), key)).toMatchObject({
    kind: 'stored',
    item: { addedBy: null },
  });
  await db
    .update(libraryItems)
    .set({ addedBy: coworker.id })
    .where(eq(libraryItems.id, first.item.id));
  expect(await findLibraryPackageUpload(db, actor, key)).toBeUndefined();
  expect(await storeLibraryPackage(db, actor, upload(actor.organisationId), key)).toEqual({
    kind: 'conflict',
  });
});

it('keeps no-key uploads independent and returns item rows', async () => {
  const actor = await actorIn();
  const first = await storeLibraryPackage(db, actor, upload(actor.organisationId));
  const second = await storeLibraryPackage(db, actor, upload(actor.organisationId));
  expect(first.kind).toBe('scorm');
  expect(second.kind).toBe('scorm');
  expect(second.id).not.toBe(first.id);
});
