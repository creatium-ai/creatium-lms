import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { afterAll, describe, expect, it } from 'vitest';
import { migrationsFolder, runMigrations, runMigrationsInPublic } from '../index.js';
import { migrateOnlineIndex } from '../online-index.js';
import * as schema from '../schema.js';
import { migrationsUpTo, removeMigrationFolders } from './migrations-up-to.js';
import { openRealPostgres } from './real-postgres.js';

const url = process.env.TEST_POSTGRES_URL;
const PREVIOUS = '0113_push_devices';
const INDEX = 'public.course_items_removed';
const WRITER_LOCK = 'lock table public.course_items in row exclusive mode';
const CREATE_INDEX = 'create index concurrently course_items_removed on public.course_items';

const runners = [
  { name: 'standard', history: 'drizzle', run: runMigrations },
  { name: 'public schema only', history: 'public', run: runMigrationsInPublic },
] as const;

afterAll(removeMigrationFolders);

describe.skipIf(!url).each(runners)(
  'the online index with the $name runner',
  ({ history, run }) => {
    it('builds while writes can still take the table lock, then records it once', async () => {
      const test = await openRealPostgres(url!, 'online_idx', migrationsUpTo(PREVIOUS));
      const db = drizzle(test.pool, { schema });
      try {
        if (history === 'public') {
          await test.pool.query('alter table drizzle.__drizzle_migrations set schema public');
        }
        const previous = await historySize(test.pool, history);
        const writer = await test.pool.connect();
        let upgrades: Promise<PromiseSettledResult<void>[]> = Promise.resolve([]);
        try {
          await writer.query('begin');
          await writer.query(WRITER_LOCK);
          upgrades = Promise.allSettled([run(db), run(db)]);
          await expect
            .poll(async () => {
              const { rows } = await test.pool.query(`
            select 1 from pg_locks where relation = 'public.course_items'::regclass
            and mode = 'ShareUpdateExclusiveLock' and granted`);
              return rows.length;
            })
            .toBe(1);
          await anotherWriter(test.pool);
          expect(await historySize(test.pool, history)).toBe(previous);
        } finally {
          await writer.query('rollback');
          writer.release();
          await upgrades;
        }
        expect(await upgrades).toEqual([
          { status: 'fulfilled', value: undefined },
          { status: 'fulfilled', value: undefined },
        ]);
        expect(await readyIndex(test.pool)).toBe(true);
        await run(db);
        expect(await historySize(test.pool, history)).toBe(previous + stepsAfter(PREVIOUS));
      } finally {
        await test.close();
      }
    }, 60_000);
  },
);

describe.skipIf(!url)('online index recovery', () => {
  it('rebuilds an invalid index left by an interrupted concurrent build', async () => {
    const test = await openRealPostgres(url!, 'online_retry', migrationsUpTo(PREVIOUS));
    try {
      const writer = await test.pool.connect();
      const builder = await test.pool.connect();
      try {
        await writer.query('begin');
        await writer.query(WRITER_LOCK);
        await builder.query("set lock_timeout = '200ms'");
        await expect(
          builder.query(`${CREATE_INDEX} (removed_at) where removed_at is not null`),
        ).rejects.toMatchObject({ code: '55P03' });
        expect(await indexReadyState(test.pool)).toBe(false);
      } finally {
        builder.release(true);
        await writer.query('rollback');
        writer.release();
      }
      await runMigrations(drizzle(test.pool, { schema }));
      expect(await indexReadyState(test.pool)).toBe(true);
    } finally {
      await test.close();
    }
  }, 60_000);

  it('leaves a differently defined index and the migration journal alone', async () => {
    const test = await openRealPostgres(url!, 'online_other', migrationsUpTo(PREVIOUS));
    try {
      const previous = await historySize(test.pool, 'drizzle');
      await test.pool.query(`${CREATE_INDEX} (removed_at)`);
      const definition = await test.pool.query('select pg_get_indexdef($1::regclass)', [INDEX]);
      await expect(runMigrations(drizzle(test.pool, { schema }))).rejects.toThrow(
        'unrelated object',
      );
      expect(await test.pool.query('select pg_get_indexdef($1::regclass)', [INDEX])).toMatchObject({
        rows: definition.rows,
      });
      expect(await historySize(test.pool, 'drizzle')).toBe(previous);
    } finally {
      await test.close();
    }
  }, 60_000);

  it('runs the preceding migration batch on an empty database', async () => {
    const test = await openRealPostgres(url!, 'online_fresh', migrationsUpTo('0000'));
    try {
      await runMigrations(drizzle(test.pool, { schema }));
      expect(await readyIndex(test.pool)).toBe(true);
      expect(await historySize(test.pool, 'drizzle')).toBeGreaterThan(90);
    } finally {
      await test.close();
    }
  }, 60_000);

  it('accepts a recorded CRLF hash and lets the ordinary migrator handle the next upgrade', async () => {
    const test = await openRealPostgres(url!, 'online_followup', migrationsUpTo(PREVIOUS));
    try {
      const db = drizzle(test.pool, { schema });
      await runMigrations(db);
      const { folder, marked } = addFollowupMigration();
      const recorded = readFileSync(join(folder, `${marked.tag}.sql`), 'utf8');
      const crlfHash = createHash('sha256')
        .update(recorded.replace(/\r?\n/g, '\r\n'))
        .digest('hex');
      await test.pool.query(
        'update drizzle.__drizzle_migrations set hash = $1 where created_at = $2',
        [crlfHash, marked.when],
      );
      expect(await migrateOnlineIndex(test.pool, folder, 'drizzle')).toBe(false);
      await migrate(db, { migrationsFolder: folder });
      expect(
        await test.pool.query("select to_regclass('public.online_followup')::text as name"),
      ).toMatchObject({ rows: [{ name: 'online_followup' }] });
    } finally {
      await test.close();
    }
  }, 60_000);
});

type Pool = Awaited<ReturnType<typeof openRealPostgres>>['pool'];

function readJournal() {
  return JSON.parse(readFileSync(join(migrationsFolder, 'meta/_journal.json'), 'utf8')) as {
    entries: { idx: number; when: number; tag: string }[];
  };
}

/** The online index, and every migration that came later. */
function stepsAfter(tag: string): number {
  const { entries } = readJournal();
  return entries.length - 1 - entries.findIndex((entry) => entry.tag === tag);
}

function addFollowupMigration(): { folder: string; marked: { tag: string; when: number } } {
  const current = readJournal();
  const previous = current.entries.at(-1);
  const marked = current.entries.find(({ tag }) => tag.endsWith('_removed_lessons'));
  if (!previous || !marked) {
    throw new Error('The online migration is missing from the journal');
  }
  const folder = migrationsUpTo(previous.tag);
  const tag = 'online_followup';
  current.entries.push({ ...previous, idx: previous.idx + 1, when: previous.when + 1, tag });
  writeFileSync(join(folder, 'meta/_journal.json'), JSON.stringify(current));
  writeFileSync(join(folder, `${tag}.sql`), 'create table public.online_followup (id int)');
  return { folder, marked };
}

async function anotherWriter(pool: Pool): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query('begin');
    await client.query(`${WRITER_LOCK} nowait`);
  } finally {
    await client.query('rollback');
    client.release();
  }
}

async function historySize(pool: Pool, schemaName: 'public' | 'drizzle'): Promise<number> {
  const answer = await pool.query<{ total: number }>(
    `select count(*)::int as total from ${schemaName}.__drizzle_migrations`,
  );
  return answer.rows[0].total;
}

async function readyIndex(pool: Pool): Promise<boolean> {
  return (await indexReadyState(pool)) === true;
}

async function indexReadyState(pool: Pool): Promise<boolean | undefined> {
  const answer = await pool.query<{ ready: boolean }>(
    'select indisready and indisvalid as ready from pg_index where indexrelid = to_regclass($1)',
    [INDEX],
  );
  return answer.rows[0]?.ready;
}
