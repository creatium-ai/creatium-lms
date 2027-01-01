import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { openRealPostgres, type RealPostgres } from '../../../__tests__/real-postgres.js';
import { type TestDb } from '../../../__tests__/test-db.js';
import { roleAssignments } from '../../../schema.js';
import { rowsOf } from '../../raw.js';
import { announcementWorld } from './world.js';

// Two at once need TEST_POSTGRES_URL, a real Postgres whose user may create a database.
const url = process.env.TEST_POSTGRES_URL;
const blocked = sql`select pid from pg_locks
  where not granted and pg_backend_pid() = any(pg_blocking_pids(pid))`;

describe.skipIf(!url)('an author who loses the role while an announcement waits', () => {
  let real: RealPostgres;
  let db: TestDb;
  beforeAll(async () => {
    real = await openRealPostgres(url!, 'announcement_rights');
    db = real.db as unknown as TestDb;
  });
  afterAll(() => real?.close());

  it.each([true, false])('adds nothing, with the notification ticked: %s', async (notify) => {
    const { add, all, sent, author, organisationId } = await announcementWorld(db);
    let answer: ReturnType<typeof add> | undefined;
    await db.transaction(async (tx) => {
      await tx.execute(
        sql`select id from organisations where id=${organisationId} for no key update`,
      );
      answer = add({ notify });
      await expect.poll(() => rowsOf(tx, blocked)).toHaveLength(1);
      await tx.delete(roleAssignments).where(eq(roleAssignments.userId, author.id));
    });
    expect(await answer).toEqual({ status: 'not_allowed' });
    expect(await all()).toEqual([]);
    expect((await sent()).notifications).toEqual([]);
  });
});
