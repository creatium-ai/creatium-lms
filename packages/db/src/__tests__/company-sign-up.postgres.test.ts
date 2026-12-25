import { type Pool } from 'pg';
import { expect, it, vi } from 'vitest';
import { checkCompanySignUp, confirmCompanySignUp, saveCompanySignUp } from '../company-sign-up.js';
import { companySignUps, companySignUpWrongCodes, organisations, users } from '../schema.js';
import { type Database } from '../sign-in.js';
import { openRealPostgres } from './real-postgres.js';

const url = process.env.TEST_POSTGRES_URL;

async function start(db: Database, slug: string, email = `${crypto.randomUUID()}@example.test`) {
  const id = crypto.randomUUID();
  await saveCompanySignUp(db, {
    id,
    email,
    slug,
    name: 'Tall Fir',
    lifetimeMs: 15 * 60_000,
    codeHash: 'a'.repeat(64),
  });
  return { id, maxTries: 5, role: 'it_admin', displayName: () => 'Sam' };
}

// Hold the first write until the second request is also waiting. PGlite has only one connection.
async function together<A, B>(
  pool: Pool,
  lock: string,
  first: () => Promise<A>,
  second: () => Promise<B>,
) {
  const waiting = async () => {
    const blocked = await pool.query(
      "SELECT 1 FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'",
    );
    return blocked.rowCount;
  };
  const gate = await pool.connect();
  try {
    await gate.query('BEGIN');
    await gate.query(lock);
    const one = first();
    await expect.poll(waiting, { timeout: 10_000 }).toBe(1);
    const two = second();
    await expect.poll(waiting, { timeout: 10_000 }).toBe(2);
    return Promise.all([one, two]);
  } finally {
    await gate.query('ROLLBACK');
    gate.release();
  }
}

it.skipIf(!url)(
  'counts the tenth wrong guess before trusting a code on a different request for the same email',
  async () => {
    const { db, pool, close } = await openRealPostgres(url ?? '', 'sign_up');
    try {
      const email = 'sam@example.test';
      const first = await start(db, 'elm', email);
      const second = await start(db, 'ash', email);
      const third = await start(db, 'fir', email);
      const check = (request: typeof first, right: boolean) =>
        checkCompanySignUp(
          db,
          { ...request, lifetimeMs: 60_000, codeHash: 'b'.repeat(64) },
          () => right,
        );
      for (let i = 0; i < 9; i++) {
        await check(i < 5 ? first : second, false);
      }
      const [, right] = await together(
        pool,
        'LOCK TABLE company_sign_up_wrong_codes IN SHARE MODE',
        () => check(second, false),
        () => check(third, true),
      );
      expect(right).toMatchObject({ guessed: true });
    } finally {
      await close();
    }
  },
  60_000,
);

it.skipIf(!url)(
  'provisions just once when two requests for one email confirm different company addresses together',
  async () => {
    const { db, pool, close } = await openRealPostgres(url ?? '', 'sign_up');
    try {
      const first = await start(db, 'elm', 'Sam@example.test');
      const second = await start(db, 'ash', 'sam@example.test');
      expect(await db.select().from(companySignUps)).toHaveLength(2);
      const provision = vi.fn(() => Promise.resolve());
      const confirm = (request: typeof first) =>
        confirmCompanySignUp(db, request, { verify: () => true, provision });

      // Hold the first INSERT until both transactions are under way. Without the email lock
      // both can pass the account lookup before either writes its company.
      const results = await together(
        pool,
        'LOCK TABLE organisations IN SHARE MODE',
        () => confirm(first),
        () => confirm(second),
      );
      expect(results).toEqual(['created', 'invalid']);
      expect(provision).toHaveBeenCalledTimes(1);
      expect(await db.select().from(organisations)).toHaveLength(1);
      expect(await db.select().from(users)).toHaveLength(1);
      expect(await db.select().from(companySignUps)).toHaveLength(1);
    } finally {
      await close();
    }
  },
  60_000,
);

it.skipIf(!url)(
  'serialises the final guess, a winning confirm, the slug and the last company slot',
  async () => {
    const { db, close } = await openRealPostgres(url ?? '', 'sign_up');
    try {
      const provision = vi.fn(() => Promise.resolve());
      const callbacks = { verify: () => true, provision };
      const missed = await start(db, 'missed');
      const verify = vi.fn(() => false);
      await Promise.all(
        Array.from({ length: 10 }, () => confirmCompanySignUp(db, missed, { verify, provision })),
      );
      expect(verify).toHaveBeenCalledTimes(5);
      expect(await confirmCompanySignUp(db, missed, callbacks)).toBe('invalid');
      expect(await db.select().from(companySignUpWrongCodes)).toHaveLength(5);

      const guess = { id: (await start(db, 'guessed')).id, maxTries: 5, lifetimeMs: 60_000 };
      await Promise.all(
        Array.from({ length: 10 }, () =>
          checkCompanySignUp(db, { ...guess, codeHash: 'b'.repeat(64) }, () => false),
        ),
      );
      expect(await db.select().from(companySignUpWrongCodes)).toHaveLength(10);

      const same = await start(db, 'same');
      const confirm = () => confirmCompanySignUp(db, same, callbacks);
      expect((await Promise.all([confirm(), confirm()])).sort()).toEqual(['created', 'invalid']);

      const competing = [await start(db, 'fir'), await start(db, 'fir')];
      const attempts = await Promise.all(
        competing.map((request) => confirmCompanySignUp(db, request, callbacks)),
      );
      expect(attempts).toContain('created');
      expect(attempts).toContainEqual({ taken: 'fir' });

      const last = [await start(db, 'oak'), await start(db, 'pine')];
      const results = await Promise.all(
        last.map((request) => confirmCompanySignUp(db, { ...request, maxCompanies: 3 }, callbacks)),
      );
      expect(results.sort()).toEqual(['created', 'full']);
      expect(provision).toHaveBeenCalledTimes(3);
      expect(await db.select().from(organisations)).toHaveLength(3);
      expect(await db.select().from(users)).toHaveLength(3);
    } finally {
      await close();
    }
  },
  60_000,
);
