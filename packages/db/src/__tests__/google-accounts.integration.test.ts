import { randomUUID } from 'node:crypto';
import { eq, inArray } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  companySignsIn,
  findGoogleLink,
  forgetGoogle,
  haveOwnSignIn,
  linkGoogle,
} from '../google-accounts.js';
import { auditEvents, googleAccounts, signInServices, vouchedAccounts } from '../schema.js';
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

describe('what else a link does', () => {
  const recordsOf = async (...people: string[]) =>
    (
      await t.db
        .select({ action: auditEvents.action, targetId: auditEvents.targetId })
        .from(auditEvents)
        .where(inArray(auditEvents.targetId, people))
    ).map(({ action, targetId }) => `${action} ${targetId}`);

  it('is in the log of each company of the account, once', async () => {
    const { googleId, subject, email } = somebody();
    const people: string[] = [];
    for (const _ of [1, 2]) {
      const company = await seedOrganisation(t.db);
      people.push(
        await seedPerson(t.db, company, { email, externalId: subject, status: 'active' }),
      );
    }
    const invited = await seedPerson(t.db, await seedOrganisation(t.db), { email });
    await linkGoogle(t.db, { googleId, subject, email });
    await linkGoogle(t.db, { googleId, subject, email });
    expect((await recordsOf(...people, invited)).sort()).toEqual(
      people.map((id) => `person.google_linked ${id}`).sort(),
    );
  });

  it('is about the invited person before their first sign-in, and nobody when it is not clear', async () => {
    const [one, two] = [somebody(), somebody()];
    const waiting = async (email: string) =>
      seedPerson(t.db, await seedOrganisation(t.db), { email });
    const [first, second] = [await waiting(one.email), await waiting(one.email)];
    await linkGoogle(t.db, { ...one, personId: second });
    expect(await recordsOf(first, second)).toEqual([`person.google_linked ${second}`]);
    const [third, fourth] = [await waiting(two.email), await waiting(two.email)];
    await linkGoogle(t.db, two);
    expect(await recordsOf(third, fourth)).toEqual([]);
  });

  it('drops the links of accounts that are nobody here any more', async () => {
    const [gone, here, fresh, next] = [somebody(), somebody(), somebody(), somebody()];
    await seedPerson(t.db, await seedOrganisation(t.db), {
      email: here.email,
      externalId: here.subject,
    });
    for (const link of [gone, here, fresh]) {
      await linkGoogle(t.db, link);
    }
    for (const { googleId } of [gone, here]) {
      const createdAt = new Date(Date.now() - 2 * 86_400_000);
      await t.db
        .update(googleAccounts)
        .set({ createdAt })
        .where(eq(googleAccounts.googleId, googleId));
    }
    await linkGoogle(t.db, next);
    expect(await findGoogleLink(t.db, gone.googleId)).toBeUndefined();
    for (const { googleId } of [here, fresh, next]) {
      expect(await findGoogleLink(t.db, googleId)).toBeDefined();
    }
  });
});
