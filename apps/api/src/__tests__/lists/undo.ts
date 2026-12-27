import { sql } from 'drizzle-orm';
import { type World } from '../world.js';

type Db = World['db'];

async function transactionOf(db: Db): Promise<string> {
  const { rows } = await db.execute<{ id: string }>(sql`select txid_current()::text as id`);
  return rows[0].id;
}

/**
 * From here on everything that happens to the database can be taken back. It has one connection, so
 * that is so for the app too. Answers with what takes it back.
 */
export async function openCase(db: Db): Promise<() => Promise<void>> {
  await db.execute(sql`begin`);
  const started = await transactionOf(db);
  return async () => {
    try {
      if ((await transactionOf(db)) !== started) {
        throw new Error('Something in this case was committed, and is left there for the next one');
      }
    } finally {
      await db.execute(sql`rollback`);
    }
  };
}
