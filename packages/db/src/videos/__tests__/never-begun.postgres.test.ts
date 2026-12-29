import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { openRealPostgres, type RealPostgres } from '../../__tests__/real-postgres.js';
import { seedVideo } from '../../__tests__/video-seeds.js';
import * as schema from '../../schema.js';
import { type Database } from '../../sign-in.js';
import { setStorageUploadId } from '../begun.js';
import { claimVideoGarbage } from '../sweep.js';

const { organisations, videos } = schema;

// The in-process database has one connection. These need TEST_POSTGRES_URL, as CI sets it.
const url = process.env.TEST_POSTGRES_URL;
const ROUNDS = 40;

describe.skipIf(!url)(
  'storage answering just as the sweep comes, on real Postgres',
  { timeout: 120_000 },
  () => {
    let pg: RealPostgres;
    let db: Database;
    let organisationId: string;

    beforeAll(async () => {
      pg = await openRealPostgres(url ?? '', 'never_begun');
      db = pg.db as unknown as Database;
      const [org] = await db.insert(organisations).values({ name: 'O' }).returning();
      organisationId = org.id;
    });
    afterAll(() => pg.close());

    /** An upload whose five minutes end this many milliseconds from now. */
    const endingIn = (ms: number) =>
      seedVideo(pg.db, organisationId, null, {
        createdAt: sql`now() - interval '5 minutes' + make_interval(secs => ${ms / 1000})`,
      });
    const rowOf = async (id: string) =>
      (await db.select().from(videos).where(eq(videos.id, id)))[0];

    it('waits for a sweep that has the row, and then says it came too late', async () => {
      const { id } = await endingIn(-1000);
      let answer: Promise<boolean> | undefined;
      await db.transaction(async (tx) => {
        const claimed = await claimVideoGarbage(tx as unknown as Database);
        expect(claimed.map((row) => row.id)).toContain(id);
        answer = setStorageUploadId(db, id, 'late');
        await tx.execute(sql`select pg_sleep(0.3)`);
      });
      expect(await answer).toBe(false);
      expect(await rowOf(id)).toMatchObject({ state: 'deleting', storageUploadId: null });
    });

    it('never leaves an upload both begun and removed', async () => {
      const seen = { begun: 0, removed: 0 };
      for (let round = 0; round < ROUNDS; round += 1) {
        const { id } = await endingIn(round % 20);
        const begin = setStorageUploadId(db, id, `up-${round}`);
        const [kept, ...sweeps] = await Promise.all([
          begin,
          claimVideoGarbage(db),
          claimVideoGarbage(db),
        ]);
        const removed = sweeps.flat().some((row) => row.id === id);
        expect(kept && removed).toBe(false);
        const row = await rowOf(id);
        expect(row.storageUploadId).toBe(kept ? `up-${round}` : null);
        expect(row.state).toBe(removed ? 'deleting' : 'uploading');
        seen[kept ? 'begun' : 'removed'] += 1;
      }
      expect(seen.begun + seen.removed).toBe(ROUNDS);
    });
  },
);
