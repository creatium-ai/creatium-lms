import { Readable } from 'node:stream';
import { sql } from 'drizzle-orm';
import { expect, it } from 'vitest';
import { schema } from '@open-lms/db';
import { openTestDb, READY, seedOrganisation, seedVideo } from '@open-lms/db/testing';
import type { LogEntry } from '../../http/request-context.js';
import { memoryMediaStore } from '../../storage/memory-multipart.js';
import { sweepVideos } from '../sweep.js';

it('counts a video once and finishes the batch when even postponing its cleanup fails', async () => {
  const { db, close } = await openTestDb();
  try {
    const org = await seedOrganisation(db);
    const store = memoryMediaStore();
    for (let i = 0; i < 3; i++) {
      const file = await seedVideo(db, org, null, { ...READY, expiresAt: new Date(0) });
      await store.put(file.storageKey, Readable.from(['v']), {
        length: 1,
        contentType: 'video/mp4',
      });
    }
    // Claiming only changes the state. Postponing moves expires_at into the future.
    await db.execute(sql`alter table videos add constraint refuse_postponement
      check (expires_at < '2020-01-01')`);
    const { deletePrefix } = store;
    const attempts: string[] = [];
    store.deletePrefix = async (key) => {
      // UPDATE RETURNING does not guarantee which file comes second.
      attempts.push(key);
      if (attempts.length === 2) {
        throw new Error('storage unavailable');
      }
      await deletePrefix(key);
    };

    const lines: LogEntry[] = [];
    const sweep = () => sweepVideos(db, store, (line) => lines.push(line));
    expect(await sweep()).toEqual({ succeeded: 2, failed: 1 });
    expect(attempts).toHaveLength(3);
    expect(store.keys()).toEqual([attempts[1]]);
    expect(await db.select().from(schema.videos)).toMatchObject([
      { storageKey: attempts[1], state: 'deleting' },
    ]);
    expect(lines).toContainEqual({ level: 'error', msg: 'video cleanup not postponed' });

    await db.execute(sql`alter table videos drop constraint refuse_postponement`);
    expect(await sweep()).toEqual({ succeeded: 1, failed: 0 });
    expect(attempts.slice(3)).toEqual([attempts[1]]);
    expect(store.keys()).toEqual([]);
    expect(await db.select().from(schema.videos)).toEqual([]);
  } finally {
    await close();
  }
});
