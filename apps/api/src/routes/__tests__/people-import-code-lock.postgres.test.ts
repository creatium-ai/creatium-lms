import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { ImportResponse } from '@open-lms/contracts';
import { listPendingImportCodeIds } from '@open-lms/db';
import {
  openRealPostgres,
  seedOrganisation,
  type OpenTestDb,
  type RealPostgres,
  type TestDb,
} from '@open-lms/db/testing';
import { seedPrincipal } from '../../__tests__/people.js';
import { signedInAs, testApp } from '../../__tests__/test-app.js';
import { type Principal } from '../../auth/principal.js';
import { noAccounts, type CodeLater } from '../../invites/accounts.js';
import { inviteSetup } from '../../invites/setup.js';
import { registerPeopleRoutes } from '../people.js';

const url = process.env.TEST_POSTGRES_URL;
it.runIf(process.env.CI)('has a real Postgres to run on in CI', () => expect(url).toBeTruthy());

describe.skipIf(!url)('CSV sign-in check cleanup on real Postgres', () => {
  let real: RealPostgres;
  let admin: Principal;

  beforeAll(async () => {
    real = await openRealPostgres(url ?? '', 'import_code_cleanup');
    const db = real.db as unknown as TestDb;
    const fixture = { db, close: real.close } as OpenTestDb;
    admin = await seedPrincipal(fixture, await seedOrganisation(db), 'it_admin');
  });
  afterAll(async () => real?.close());

  const pending = () =>
    listPendingImportCodeIds(real.db, admin.organisationId, new Date(Date.now() + 60_000), 10);

  async function importAdmin(email: string, turnOn: CodeLater['turnOn']) {
    const setup = inviteSetup({
      accounts: { ...noAccounts, codeLater: { serverRole: 'lms-admin', turnOn } },
    });
    const { app } = testApp(
      (api) => registerPeopleRoutes(api, () => real.db, setup),
      signedInAs(admin),
    );
    const res = await request(app)
      .post('/people/import')
      .type('text/csv')
      .send(`email,role\n${email},admin`)
      .timeout({ response: 7_000 });
    expect(res.status).toBe(200);
    return ImportResponse.parse(res.body);
  }

  it('returns the committed result while a pending check is locked', async () => {
    const client = await real.pool.connect();
    vi.stubEnv('REQUIRE_ADMIN_MFA', 'true');
    try {
      await client.query('begin');
      const turnOn = vi.fn<CodeLater['turnOn']>(async ({ personId }) => {
        const locked = await client.query(
          'select person_id from pending_import_codes where organisation_id = $1 and person_id = $2 for update',
          [admin.organisationId, personId],
        );
        expect(locked.rowCount).toBe(1);
        return 'asked';
      });
      const saved = await importAdmin('locked@example.test', turnOn);
      expect(saved).toMatchObject({ added: 1, signInCode: { asked: 1 } });
      expect(turnOn).toHaveBeenCalledTimes(1);
      expect(await pending()).toEqual([turnOn.mock.calls[0]?.[0].personId]);
      expect(await importAdmin('unlocked@example.test', async () => 'asked')).toMatchObject({
        added: 1,
        signInCode: { asked: 1 },
      });
      expect(await pending()).toEqual([turnOn.mock.calls[0]?.[0].personId]);
    } finally {
      vi.unstubAllEnvs();
      await client.query('rollback');
      client.release();
    }
  }, 15_000);
});
