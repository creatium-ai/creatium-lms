import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { CompanySignUpResponse } from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import { openRealPostgres, type RealPostgres } from '@open-lms/db/testing';
import { POSTGRES_URL } from '../../__tests__/at-once.js';
import { localRequest } from '../../__tests__/local-request.js';
import { createApp } from '../../app.js';
import { noAccounts } from '../../invites/accounts.js';
import { startCatcher, type Catcher } from '../../mail/__tests__/catcher.js';
import { smtpMailer } from '../../mail/smtp.js';
import { codeIn, seedJoinCompany } from './domain-join-world.js';

const SEATS = 6;
const PEOPLE = 10;

describe.skipIf(!POSTGRES_URL)('joining over real connections and real mail', () => {
  let pg: RealPostgres;
  let catcher: Catcher;
  beforeAll(async () => {
    pg = await openRealPostgres(POSTGRES_URL ?? '', 'domain_join_api');
    catcher = await startCatcher();
  }, 60_000);
  afterAll(async () => {
    vi.unstubAllEnvs();
    await catcher.close();
    await pg.close();
  });

  it.each(['true', 'false'])(
    'fills the last places (COMPANY_SIGN_UP %s)',
    async (signUp) => {
      const slug = 'elm-' + signUp;
      const { path, org } = await seedJoinCompany(pg.db, slug);
      vi.stubEnv('COMPANY_SIGN_UP', signUp);
      vi.stubEnv('COMPANY_MAX_PEOPLE', String(SEATS));
      const open = vi.fn(async () => ({ ok: true as const, issueSignInPass: () => 'pass' }));
      const mailer = smtpMailer({
        host: '127.0.0.1',
        port: catcher.port,
        secure: false,
        from: 'lms@example.test',
      });
      const byCode = { offered: async () => true, open };
      const app = createApp({
        db: pg.db,
        invites: { mailer, accounts: { ...noAccounts, byCode }, webOrigin: 'https://lms.example' },
      });

      const join = async (_: unknown, person: number) => {
        const email = `person${person}@${slug}.example`;
        const asked = await localRequest(app, 'post', path + '/join', { email });
        const { id } = CompanySignUpResponse.parse(asked.body);
        const mail = await vi.waitFor(
          () => {
            const found = catcher.mails.find(({ recipients }) => recipients.includes(email));
            expect(found?.recipients).toEqual([email]);
            return found!;
          },
          { timeout: 10_000 },
        );
        expect(mail.subject).toBe('Your code to join a learning platform');
        return { id, code: codeIn(mail.parts['text/plain']) };
      };
      const proofs = await Promise.all(Array.from({ length: PEOPLE }, join));
      const answers = await Promise.all(
        proofs.map((proof) => localRequest(app, 'post', path + '/join/confirm', proof)),
      );
      mailer.close();

      const outcomes = answers.map(({ body }) => (body as { outcome?: string }).outcome);
      expect(outcomes.filter((outcome) => outcome === 'created')).toHaveLength(SEATS);
      expect(outcomes.filter((outcome) => outcome === 'unavailable')).toHaveLength(PEOPLE - SEATS);
      // Three are under way at a time, so two more can ask before the last place is gone.
      expect(open.mock.calls.length).toBeLessThanOrEqual(SEATS + 2);
      const { users, roleAssignments, domainJoinCodes } = schema;
      expect(await pg.db.$count(users, eq(users.organisationId, org))).toBe(SEATS);
      expect(await pg.db.$count(roleAssignments)).toBe(0);
      expect(await pg.db.$count(domainJoinCodes)).toBe(0);
    },
    30_000,
  );
});
