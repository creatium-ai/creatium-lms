import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedActor } from '../../__tests__/people.js';
import { openRealPostgres, type RealPostgres } from '../../__tests__/real-postgres.js';
import { seedOrganisation, type TestDb } from '../../__tests__/test-db.js';
import { partOf, whileChanging } from '../../__tests__/while-changing.js';
import { acceptCompanyPolicy, openCompanyPolicy } from '../mine.js';
import { findCompanyPolicy } from '../read.js';
import { madePolicy, save, TEXT } from './seeds.js';

// The in-process database has one connection. This needs TEST_POSTGRES_URL, as CI sets it.
const url = process.env.TEST_POSTGRES_URL;

it.runIf(process.env.CI)('has a real Postgres to run on in CI', () => {
  expect(url).toBeTruthy();
});

describe.skipIf(!url)('two people at once', { timeout: 60_000 }, () => {
  let pg: RealPostgres;
  let db: TestDb;
  beforeAll(async () => {
    pg = await openRealPostgres(url as string, 'company_policies');
    db = pg.db as unknown as TestDb;
  });
  afterAll(() => pg?.close());

  it('the second to change what both saw is told, and there is one new version', async () => {
    const org = await seedOrganisation(db);
    const [one, two] = [await seedActor(db, org, 'it_admin'), await seedActor(db, org, 'it_admin')];
    const policy = await madePolicy(db, one);
    const words = (text: string) => ({ content: TEXT(text), acceptAgain: true });
    const second = await whileChanging(
      pg,
      (other) => save(partOf(other), one, policy, words('First')),
      () => save(db, two, policy, words('Second')),
    );
    expect(second).toEqual({ ok: false, refused: 'changed' });
    expect(await findCompanyPolicy(db, org, policy.id)).toMatchObject({
      version: 2,
      content: TEXT('First'),
    });
  });

  it('a person who accepts twice at once has one answer', async () => {
    const org = await seedOrganisation(db);
    const admin = await seedActor(db, org, 'it_admin');
    const { id: policyId } = await madePolicy(db, admin);
    const reader = { organisationId: org, userId: admin.id };
    const accept = () => acceptCompanyPolicy(db, reader, { policyId, version: 1 });
    expect(await Promise.all([accept(), accept()])).toEqual(['accepted', 'accepted']);
    expect(await openCompanyPolicy(db, reader)).toEqual({ policy: null, left: 0 });
    expect(await findCompanyPolicy(db, org, policyId)).toMatchObject({ accepted: 1, people: 1 });
  });
});
