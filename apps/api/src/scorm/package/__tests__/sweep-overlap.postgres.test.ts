import { randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import { readJobs, schema, type Database } from '@open-lms/db';
import { openRealPostgres } from '@open-lms/db/testing';
import { drizzle } from 'drizzle-orm/node-postgres';
import { expect, it } from 'vitest';
import { memoryMediaStore } from '../../../storage/memory-multipart.js';
import { startPackageSweep } from '../sweep.js';

const { organisations, packageLeftovers } = schema;
const url = process.env.TEST_POSTGRES_URL;

async function notePrefix(db: Database) {
  const [organisation] = await db
    .insert(organisations)
    .values({ name: 'Package cleanup' })
    .returning();
  const prefix = `scorm/${organisation.id}/${randomUUID()}/${randomUUID()}/`;
  await db
    .insert(packageLeftovers)
    .values({ organisationId: organisation.id, storagePrefix: prefix });
  return prefix;
}

it.skipIf(!url)(
  'skips a second ordinary package sweep while the first worker is healthy',
  async () => {
    const pg = await openRealPostgres(url ?? '', 'ordinary_package_sweep');
    const clients: { release: () => void }[] = [];
    let sweeping: Promise<void> | undefined;
    let checking: Promise<void> | undefined;
    const unblock = Promise.withResolvers<void>();
    const overlap = Promise.withResolvers<void>();
    const attempted: string[] = [];
    try {
      const first = await pg.pool.connect();
      clients.push(first);
      const second = await pg.pool.connect();
      clients.push(second);
      const prefix = await notePrefix(pg.db);
      const store = memoryMediaStore();
      await store.put(prefix + 'lesson.html', Readable.from(['x']), {
        length: 1,
        contentType: 'text/html',
      });
      const firstStore = {
        ...store,
        async deletePrefix(which: string, mayGoOn?: () => Promise<void>) {
          attempted.push(which);
          await unblock.promise;
          await store.deletePrefix(which, mayGoOn);
        },
      };
      const secondStore = {
        ...store,
        async deletePrefix(which: string, mayGoOn?: () => Promise<void>) {
          attempted.push(which);
          overlap.resolve();
          await store.deletePrefix(which, mayGoOn);
        },
      };
      // Run only the startup round for each worker. Stopping clears the timers and awaits that round.
      sweeping = Promise.resolve(
        startPackageSweep(drizzle(first, { schema }), firstStore, () => undefined)(),
      );
      await expect.poll(() => attempted).toEqual([prefix]);
      checking = Promise.resolve(
        startPackageSweep(drizzle(second, { schema }), secondStore, () => undefined)(),
      );
      const result = await Promise.race([
        checking.then(() => 'skipped'),
        overlap.promise.then(() => 'overlapped'),
      ]);
      expect(result).toBe('skipped');
      expect(attempted).toEqual([prefix]);
      unblock.resolve();
      await sweeping;
      expect(await readJobs(pg.db)).toMatchObject([{ name: 'package-files', outcome: 'worked' }]);
      expect(await pg.db.select().from(packageLeftovers)).toEqual([]);
      expect(store.keys()).toEqual([]);
    } finally {
      unblock.resolve();
      await Promise.all([sweeping, checking]);
      clients.forEach((client) => client.release());
      await pg.close();
    }
  },
);
