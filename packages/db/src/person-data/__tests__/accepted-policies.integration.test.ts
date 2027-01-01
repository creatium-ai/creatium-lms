import { afterAll, beforeAll, expect, it } from 'vitest';
import { seedActor } from '../../__tests__/people.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../__tests__/test-db.js';
import { madePolicy, save, TEXT } from '../../company-policies/__tests__/seeds.js';
import { acceptCompanyPolicy } from '../../company-policies/mine.js';
import { exportOwnData } from '../export.js';

let t: OpenTestDb;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());

it('a file of own data names a policy as it was when it was accepted', async () => {
  const organisationId = await seedOrganisation(t.db);
  const admin = await seedActor(t.db, organisationId, 'it_admin');
  const policy = await madePolicy(t.db, admin, { title: 'House rules' });
  const reader = { organisationId, userId: admin.id };
  await acceptCompanyPolicy(t.db, reader, { policyId: policy.id, version: 1 });
  const renamed = { title: 'New rules', content: TEXT('Two'), acceptAgain: true };
  await save(t.db, admin, policy, renamed);
  const rows: unknown[] = [];
  const take = ({ as }: { as: string }, found: unknown[]) => {
    rows.push(...(as === 'accepted_policies' ? found : []));
  };
  await exportOwnData(t.db, admin, { take, finish: () => Promise.resolve('the file') });
  expect(rows).toEqual([
    { policy: 'House rules', version: 1, accepted_at: expect.any(String) },
  ]);
});
