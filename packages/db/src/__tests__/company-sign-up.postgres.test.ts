import { expect, it, vi } from 'vitest';
import { checkCompanySignUp, confirmCompanySignUp, saveCompanySignUp } from '../company-sign-up.js';
import { companySignUpWrongCodes, organisations, users } from '../schema.js';
import { openRealPostgres } from './real-postgres.js';

const url = process.env.TEST_POSTGRES_URL;

// PGlite has one connection. Here each caller can hold a transaction open on its own.
it.skipIf(!url)(
  'serialises the final guess, a winning confirm, the slug and the last company slot',
  async () => {
    const { db, close } = await openRealPostgres(url ?? '', 'sign_up');
    try {
      const start = async (slug: string) => {
        const id = crypto.randomUUID();
        await saveCompanySignUp(db, {
          id,
          email: `${id}@example.test`,
          slug,
          name: 'Tall Fir',
          lifetimeMs: 15 * 60_000,
          codeHash: 'a'.repeat(64),
        });
        return { id, maxTries: 5, role: 'it_admin', displayName: () => 'Sam' };
      };
      const provision = vi.fn(() => Promise.resolve());
      const callbacks = { verify: () => true, provision };
      const missed = await start('missed');
      const verify = vi.fn(() => false);
      await Promise.all(
        Array.from({ length: 10 }, () => confirmCompanySignUp(db, missed, { verify, provision })),
      );
      expect(verify).toHaveBeenCalledTimes(5);
      expect(await confirmCompanySignUp(db, missed, callbacks)).toBe('invalid');

      const guess = { id: (await start('guessed')).id, maxTries: 5, lifetimeMs: 60_000 };
      await Promise.all(
        Array.from({ length: 10 }, () =>
          checkCompanySignUp(db, { ...guess, codeHash: 'b'.repeat(64) }, () => false),
        ),
      );
      expect(await db.select().from(companySignUpWrongCodes)).toHaveLength(5);

      const same = await start('same');
      const confirm = () => confirmCompanySignUp(db, same, callbacks);
      expect((await Promise.all([confirm(), confirm()])).sort()).toEqual(['created', 'invalid']);

      const competing = [await start('fir'), await start('fir')];
      const attempts = await Promise.all(
        competing.map((request) => confirmCompanySignUp(db, request, callbacks)),
      );
      expect(attempts).toContain('created');
      expect(attempts).toContainEqual({ taken: 'fir' });

      const last = [await start('oak'), await start('pine')];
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
