import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedCourse } from '../../__tests__/course-seeds.js';
import { openRealPostgres, type RealPostgres } from '../../__tests__/real-postgres.js';
import { seedOrganisation, type TestDb } from '../../__tests__/test-db.js';
import { countNotEmailed } from '../../course-emails/index.js';
import * as schema from '../../schema.js';
import {
  emailFailed,
  emailSent,
  endOverdueEmails,
  endRestoredEmails,
  takeEmail,
} from '../index.js';

// These need TEST_POSTGRES_URL, a real Postgres whose user may create a database.
const url = process.env.TEST_POSTGRES_URL;
const SENT = 300_000;
const WAITING = 20_000;
// Each takes well under a second. One that compares everyone with everyone takes far longer.
const STATEMENT_LIMIT_MS = 5_000;
const KINDS = ['course_assigned'];
const TABLES = ['users', 'organisations', 'courses', 'person_invites', 'mail_queue'];

// Without this, dropping the variable from CI would skip the tests below and stay green.
it.runIf(process.env.CI)('has a real Postgres to run on in CI', () => {
  expect(url).toBeTruthy();
});

describe.skipIf(!url)('a long queue that Postgres knows nothing of', { timeout: 180_000 }, () => {
  let real: RealPostgres;
  let pool: pg.Pool;
  let db: TestDb;
  let org: string;

  /** So many invited people, whose invite was sent, each with so many emails. */
  const fill = async (people: number, state: 'waiting' | 'sent', emails: number): Promise<void> => {
    await real.pool.query(
      `with added as (insert into users (organisation_id, email, status)
          select $1::uuid, gen_random_uuid() || '@example.test', 'invited'
          from generate_series(1, $2::int) returning id),
        invited as (insert into person_invites
          (organisation_id, user_id, token_hash, expires_at, last_mail_outcome)
          select $1::uuid, id, encode(sha256(id::text::bytea), 'hex'), now(), 'sent' from added)
      insert into mail_queue
        (organisation_id, user_id, kind, course_id, key, state, ended_at, claim, send_at)
      select $1::uuid, added.id, 'course_assigned', $4::uuid, gen_random_uuid(),
        $5::text, case when $5::text = 'sent' then now() end,
        case when $5::text = 'sent' then gen_random_uuid() end, now() - interval '1 hour'
      from added, generate_series(1, $3::int)`,
      [org, people, emails, await seedCourse(db, org), state],
    );
  };

  // Postgres does not look at the tables by itself: it goes on planning for a queue where
  // nothing waits.
  beforeAll(async () => {
    real = await openRealPostgres(url ?? '', 'mail_queue_scale');
    for (const table of TABLES) {
      await real.pool.query(`alter table ${table} set (autovacuum_enabled = false)`);
    }
    const { connectionString } = real.pool.options;
    pool = new pg.Pool({ connectionString, max: 4, statement_timeout: STATEMENT_LIMIT_MS });
    db = drizzle(pool, { schema }) as unknown as TestDb;
    org = await seedOrganisation(db);
    await fill(WAITING, 'sent', SENT / WAITING);
    await real.pool.query('analyze');
    await fill(WAITING, 'waiting', 1);
  }, 120_000);
  afterAll(async () => {
    await pool.end();
    await real.close();
  });

  /** The longest of a few, in milliseconds. */
  const longest = async (what: string, run: () => Promise<unknown>, times = 5): Promise<void> => {
    let most = 0;
    for (let n = 0; n < times; n += 1) {
      const started = Date.now();
      await run();
      most = Math.max(most, Date.now() - started);
    }
    console.info(`${what}: ${most} ms`);
    expect(most).toBeLessThan(STATEMENT_LIMIT_MS);
  };
  const take = async () => (await takeEmail(db, { kinds: KINDS }))!;
  const refused = { failure: 'EENVELOPE 550', is: 'refused' } as const;

  it('gives one email, and writes down how it went', async () => {
    await longest('taken and sent', async () => emailSent(db, await take()), 20);
    await longest('taken and refused', async () => emailFailed(db, await take(), refused));
  });

  it('does not look through what may not be sent yet', async () => {
    await db.execute(sql`update courses set published = false`);
    await longest('held back', () => endOverdueEmails(db, KINDS), 1);
    const inTheWay = await db.$count(schema.mailQueue, sql`ended_at is null and not held`);
    expect(inTheWay).toBe(0);
    await longest('nothing to take', async () => expect(await take()).toBeUndefined());
    await db.execute(sql`update courses set published = true`);
    await longest('let go', () => endOverdueEmails(db, KINDS), 1);
    expect(await take()).toBeDefined();
  });

  it('ends what is over, counts for the admin, and notices a backup', async () => {
    await db.execute(sql`update mail_queue_turn set paused_since = now()`);
    await longest('looked for what is over', () => endOverdueEmails(db, KINDS));
    await longest('counted', () => countNotEmailed(db, org));
    await longest('looked for a backup', () => endRestoredEmails(db));
  });
});
