import { eq } from 'drizzle-orm';
import { expect, it, vi } from 'vitest';
import { UploadedLibraryPackage } from '@open-lms/contracts';
import { companyStorageBytes, schema } from '@open-lms/db';
import { MiB, openRealPostgres, seedOrganisation, type TestDb } from '@open-lms/db/testing';
import { POSTGRES_URL } from '../../__tests__/at-once.js';
import { localRequest } from '../../__tests__/local-request.js';
import { seedPrincipal } from '../../__tests__/people.js';
import { signedInAs, testApp } from '../../__tests__/test-app.js';
import { cmi5Zip, courseXml } from '../../cmi5/__tests__/cmi5-world.js';
import { packageZip } from '../../scorm/__tests__/player-world.js';
import { manifest12, SECOND_SCO } from '../../scorm/package/__tests__/packages.js';
import { sweepPackages } from '../../scorm/package/sweep.js';
import { memoryStore } from '../../storage/memory-store.js';
import { registerLibraryPackageUploadRoute } from '../library-package-upload.js';

function deferred<T>() {
  let release: (value: T) => void = () => undefined;
  const promise = new Promise<T>((resolve) => {
    release = resolve;
  });
  return { promise, release };
}

const gateFor = () => ({ entered: deferred<string>(), resume: deferred<void>() });

function gatedStore(storeBeforeWaiting = false) {
  const store = memoryStore();
  const put = store.put.bind(store);
  const gates = [gateFor(), gateFor()] as const;
  const prefixes: string[] = [];
  store.put = async (key, body, options) => {
    const prefix = key.split('/').slice(0, 4).join('/') + '/';
    if (!prefixes.includes(prefix)) {
      prefixes.push(prefix);
    }
    const gate = gates[prefixes.indexOf(prefix)];
    if (!gate) {
      throw new Error('More than two package upload attempts reached storage');
    }
    if (storeBeforeWaiting) {
      await put(key, body, options);
    }
    gate.entered.release(prefix);
    await gate.resume.promise;
    if (!storeBeforeWaiting) {
      await put(key, body, options);
    }
  };
  return { store, gates };
}

async function reached(gate: Promise<string>, request: Promise<unknown>) {
  return Promise.race([
    gate,
    request.then(() => {
      throw new Error('The upload answered before it reserved a storage prefix');
    }),
  ]);
}

async function sweepReplay(db: TestDb, store: ReturnType<typeof memoryStore>, prefix: string) {
  const sweep = () => sweepPackages(db, store, () => undefined);
  const idle = { succeeded: 0, failed: 0 };
  const leftovers = schema.packageLeftovers;
  expect(await db.select().from(leftovers)).toMatchObject([{ storagePrefix: prefix }]);
  expect(await sweep()).toEqual(idle);
  expect([...store.objects.keys()].some((key) => key.startsWith(prefix))).toBe(true);

  // Make only the losing reservation due without waiting for its grace period.
  await db
    .update(leftovers)
    .set({ removedAt: new Date(0) })
    .where(eq(leftovers.storagePrefix, prefix));
  expect(await sweep()).toEqual({ succeeded: 1, failed: 0 });
  expect(await sweep()).toEqual(idle);
}

it.skipIf(!POSTGRES_URL).each(['immediate', 'deferred'] as const)(
  'keeps only the winning prefix when two keyed library uploads overlap with %s cleanup',
  async (cleanup) => {
    const real = await openRealPostgres(POSTGRES_URL ?? '', 'library_upload_race');
    const db = real.db as unknown as TestDb;
    const {
      store,
      gates: [firstGate, secondGate],
    } = gatedStore();
    const unfinished: Promise<unknown>[] = [];
    try {
      const organisationId = await seedOrganisation(db);
      const actor = await seedPrincipal({ db, close: real.close }, organisationId, 'author');
      const app = testApp(
        (api) => registerLibraryPackageUploadRoute(api, () => db, store),
        signedInAs(actor),
      ).app;
      const path = `/library-items/packages/scorm?key=${crypto.randomUUID()}`;
      const send = (archive: Buffer) =>
        localRequest(app, 'post', path, archive, { 'content-type': 'application/zip' });

      const first = send(packageZip());
      unfinished.push(first);
      const firstPrefix = await reached(firstGate.entered.promise, first);
      const winningBytes = Buffer.from('The winning archive supplied this file');
      const second = send(
        packageZip(
          [{ name: 'two.html', data: winningBytes }],
          manifest12('index.html', SECOND_SCO),
        ),
      );
      unfinished.push(second);
      const winningPrefix = await reached(secondGate.entered.promise, second);
      expect(firstPrefix).not.toBe(winningPrefix);
      const marks = () =>
        db
          .select()
          .from(schema.packageLeftovers)
          .where(eq(schema.packageLeftovers.organisationId, organisationId));
      expect((await marks()).map(({ storagePrefix }) => storagePrefix).sort()).toEqual(
        [firstPrefix, winningPrefix].sort(),
      );

      secondGate.resume.release();
      const winner = await second;
      expect(winner.status).toBe(201);
      if (cleanup === 'deferred') {
        vi.spyOn(store, 'deletePrefix').mockRejectedValueOnce(new Error('Storage timed out'));
      }
      firstGate.resume.release();
      const replay = await first;
      expect(replay).toMatchObject({ status: 201, body: winner.body });
      if (cleanup === 'deferred') {
        await sweepReplay(db, store, firstPrefix);
      }

      const holders = await db.select().from(schema.libraryItems);
      expect(holders).toMatchObject([{ id: UploadedLibraryPackage.parse(winner.body).id }]);
      const uses = await db.select().from(schema.scormPackages);
      expect(
        uses.map(({ libraryItemId, storagePrefix }) => ({ libraryItemId, storagePrefix })),
      ).toEqual(
        Array.from({ length: 2 }, () => ({
          libraryItemId: holders[0].id,
          storagePrefix: winningPrefix,
        })),
      );
      expect(
        await db
          .select({ used: companyStorageBytes })
          .from(schema.organisations)
          .where(eq(schema.organisations.id, organisationId)),
      ).toEqual([{ used: uses[0].totalBytes }]);
      expect(store.objects.size).toBe(uses[0].fileCount);
      expect([...store.objects.keys()].every((key) => key.startsWith(winningPrefix))).toBe(true);
      expect(store.objects.get(winningPrefix + 'two.html')?.bytes).toEqual(winningBytes);
      expect(await marks()).toEqual([]);
    } finally {
      firstGate.resume.release();
      secondGate.resume.release();
      await Promise.allSettled(unfinished);
      await real.close();
    }
  },
  120_000,
);

it.skipIf(!POSTGRES_URL)(
  'cleans the staged files when two different packages compete for the last storage',
  async () => {
    const real = await openRealPostgres(POSTGRES_URL ?? '', 'library_upload_quota');
    const db = real.db as unknown as TestDb;
    const {
      store,
      gates: [scormGate, cmi5Gate],
    } = gatedStore(true);
    const unfinished: Promise<unknown>[] = [];
    vi.stubEnv('COMPANY_MAX_STORAGE_MB', '1');
    try {
      const organisationId = await seedOrganisation(db);
      const actor = await seedPrincipal({ db, close: real.close }, organisationId, 'author');
      const app = testApp(
        (api) => registerLibraryPackageUploadRoute(api, () => db, store),
        signedInAs(actor),
      ).app;
      const send = (kind: 'scorm' | 'cmi5', archive: Buffer) =>
        localRequest(
          app,
          'post',
          `/library-items/packages/${kind}?key=${crypto.randomUUID()}`,
          archive,
          {
            'content-type': 'application/zip',
          },
        );
      const media = { name: 'large.bin', data: Buffer.alloc(600 * 1024, 42), method: 0 };
      const scorm = send('scorm', packageZip([media]));
      unfinished.push(scorm);
      const winningPrefix = await reached(scormGate.entered.promise, scorm);
      const cmi5 = send('cmi5', cmi5Zip(courseXml(), [media]));
      unfinished.push(cmi5);
      const losingPrefix = await reached(cmi5Gate.entered.promise, cmi5);
      const marks = () => db.select().from(schema.packageLeftovers);
      expect((await marks()).map(({ storagePrefix }) => storagePrefix).sort()).toEqual(
        [winningPrefix, losingPrefix].sort(),
      );
      const written = () => [...store.objects.keys()];
      expect(written().some((key) => key.startsWith(winningPrefix))).toBe(true);
      expect(written().some((key) => key.startsWith(losingPrefix))).toBe(true);
      expect(await db.select().from(schema.libraryItems)).toEqual([]);

      scormGate.resume.release();
      const winner = await scorm;
      expect(winner.status).toBe(201);
      const item = UploadedLibraryPackage.parse(winner.body);
      cmi5Gate.resume.release();
      expect(await cmi5).toMatchObject({
        status: 409,
        body: { error: { code: 'company_storage_limit' } },
      });
      expect(await db.select().from(schema.libraryItems)).toMatchObject([{ id: item.id }]);
      const rows = await db.select().from(schema.scormPackages);
      expect(rows).toMatchObject([{ libraryItemId: item.id, storagePrefix: winningPrefix }]);
      expect(await db.select().from(schema.cmi5Packages)).toEqual([]);
      expect(rows[0].totalBytes).toBeGreaterThan(MiB / 2);
      expect(rows[0].totalBytes).toBeLessThan(MiB);
      expect(
        await db
          .select({ used: companyStorageBytes })
          .from(schema.organisations)
          .where(eq(schema.organisations.id, organisationId)),
      ).toEqual([{ used: rows[0].totalBytes }]);
      expect(written()).toHaveLength(rows[0].fileCount);
      expect(written().every((key) => key.startsWith(winningPrefix))).toBe(true);
      expect(await marks()).toEqual([]);
    } finally {
      scormGate.resume.release();
      cmi5Gate.resume.release();
      await Promise.allSettled(unfinished);
      vi.unstubAllEnvs();
      await real.close();
    }
  },
  120_000,
);
