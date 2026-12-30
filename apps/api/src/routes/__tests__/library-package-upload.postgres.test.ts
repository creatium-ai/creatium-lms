import { eq } from 'drizzle-orm';
import { expect, it } from 'vitest';
import { schema } from '@open-lms/db';
import { openRealPostgres, seedOrganisation, type TestDb } from '@open-lms/db/testing';
import { POSTGRES_URL } from '../../__tests__/at-once.js';
import { localRequest } from '../../__tests__/local-request.js';
import { seedPrincipal } from '../../__tests__/people.js';
import { signedInAs, testApp } from '../../__tests__/test-app.js';
import { packageZip } from '../../scorm/__tests__/player-world.js';
import { manifest12, SECOND_SCO } from '../../scorm/package/__tests__/packages.js';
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

function gatedStore() {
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
    gate.entered.release(prefix);
    await gate.resume.promise;
    await put(key, body, options);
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

it.skipIf(!POSTGRES_URL)(
  'keeps only the winning prefix when two keyed library uploads overlap',
  async () => {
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
      firstGate.resume.release();
      const replay = await first;
      expect(replay).toMatchObject({ status: 201, body: winner.body });

      const holders = await db.select().from(schema.libraryItems);
      expect(holders).toHaveLength(1);
      const uses = await db.select().from(schema.scormPackages);
      expect(
        uses.map(({ libraryItemId, storagePrefix }) => ({ libraryItemId, storagePrefix })),
      ).toEqual(
        Array.from({ length: 2 }, () => ({
          libraryItemId: holders[0].id,
          storagePrefix: winningPrefix,
        })),
      );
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
