import { schema } from '@open-lms/db';
import { openTestDb, seedOrganisation, type OpenTestDb } from '@open-lms/db/testing';
import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest';
import { type LogEntry } from '../../http/request-context.js';
import { warnOfAccountsNotKept } from '../not-kept.js';

let t: OpenTestDb;
beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());
afterEach(() => vi.unstubAllEnvs());

async function said(shared: string) {
  vi.stubEnv('COMPANY_SIGN_UP', 'true');
  vi.stubEnv('COMPANY_ADDRESSES', 'true');
  vi.stubEnv('COMPANY_SHARED_ACCOUNTS', shared);
  const lines: LogEntry[] = [];
  await warnOfAccountsNotKept(t.db, (entry) => lines.push(entry));
  return lines;
}

it('names the services whose accounts were never kept, once accounts are shared', async () => {
  expect(await said('true')).toEqual([]);
  const organisationId = await seedOrganisation(t.db);
  await t.db.insert(schema.signInServices).values([
    { alias: 'maple-sso', organisationId },
    { alias: 'done-sso', organisationId, accountsKeptAt: new Date() },
  ]);
  expect(await said('false')).toEqual([]);
  expect(await said('true')).toMatchObject([{ level: 'warn', services: ['maple-sso'] }]);
});
