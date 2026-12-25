import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  companySignsIn,
  findGoogleLink,
  forgetGoogle,
  haveOwnSignIn,
  linkGoogle,
} from '../google-accounts.js';
import { googleAccounts, signInServices, vouchedAccounts } from '../schema.js';
import { openTestDb, seedOrganisation, seedPerson, type OpenTestDb } from './test-db.js';

let t: OpenTestDb;
beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());

const somebody = () => {
  const id = randomUUID();
  return { googleId: `google-${id}`, subject: `account-${id}`, email: `kim-${id}@example.test` };
};

describe('which account a Google account opens', () => {
  it('is kept by the two ids, without the address itself', async () => {
    const link = somebody();
    expect(await linkGoogle(t.db, link)).toBe(true);
    expect(await linkGoogle(t.db, { ...link, email: link.email.toUpperCase() })).toBe(true);
    const found = await findGoogleLink(t.db, link.googleId);
    expect(found?.subject).toBe(link.subject);
    expect(found?.madeFor(link.email)).toBe(true);
    expect(found?.madeFor('other@example.test')).toBe(false);
    expect(JSON.stringify(await t.db.select().from(googleAccounts))).not.toContain(link.email);
  });

  it('is one for one: neither side can be taken over', async () => {
    const link = somebody();
    await linkGoogle(t.db, link);
    expect(await linkGoogle(t.db, { ...link, googleId: 'another' })).toBe(false);
    expect(await linkGoogle(t.db, { ...link, subject: 'another' })).toBe(false);
    expect((await findGoogleLink(t.db, link.googleId))?.subject).toBe(link.subject);
    expect(await findGoogleLink(t.db, 'another')).toBeUndefined();
  });

  it('is made anew once the account has another address, or the link was dropped', async () => {
    const link = somebody();
    await linkGoogle(t.db, link);
    const next = { ...link, googleId: `next-${link.googleId}`, email: `new-${link.email}` };
    expect(await linkGoogle(t.db, next)).toBe(true);
    expect(await findGoogleLink(t.db, link.googleId)).toBeUndefined();
    await forgetGoogle(t.db, next.googleId);
    expect(await linkGoogle(t.db, link)).toBe(true);
  });
});

it('knows whose sign-in a company decides', async () => {
  const [open, own] = [await seedOrganisation(t.db), await seedOrganisation(t.db)];
  await t.db.insert(signInServices).values({ alias: `sso-${own}`, organisationId: own });
  expect([await haveOwnSignIn(t.db, [open]), await haveOwnSignIn(t.db, [open, own])]).toEqual([
    false,
    true,
  ]);
  const { subject, email } = somebody();
  expect(await companySignsIn(t.db, { subject, email })).toBe(false);
  await seedPerson(t.db, open, { email, externalId: subject });
  expect(await companySignsIn(t.db, { subject, email })).toBe(false);
  const there = { email: `work-${email}`, externalId: subject, status: 'active' } as const;
  await seedPerson(t.db, own, there);
  expect(await companySignsIn(t.db, { subject, email })).toBe(true);
  const others = { subject: 'another', email: `WORK-${email}` };
  expect(await companySignsIn(t.db, others)).toBe(true);

  const other = somebody();
  await t.db.insert(vouchedAccounts).values({ alias: 'school', subject: other.subject });
  expect(await companySignsIn(t.db, other)).toBe(true);
});

it('gives a company no say over somebody whose address it only typed in', async () => {
  const [open, own] = [await seedOrganisation(t.db), await seedOrganisation(t.db)];
  await t.db.insert(signInServices).values({ alias: `sso-${own}`, organisationId: own });
  const { subject, email } = somebody();
  await seedPerson(t.db, own, { email, status: 'invited' });
  // Their first sign-in would make them that person.
  expect(await companySignsIn(t.db, { subject, email })).toBe(true);
  expect(await companySignsIn(t.db, { subject, email, byInvite: true })).toBe(false);
  await seedPerson(t.db, open, { email, externalId: subject });
  expect(await companySignsIn(t.db, { subject, email })).toBe(false);
});
