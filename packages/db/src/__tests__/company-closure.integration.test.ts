import { afterAll, beforeAll, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { CompanyClosedError } from '../company-access.js';
import { findPersonBySubject, findPersonForSignIn, markSignedIn } from '../sign-in.js';
import { findOrganisationBySlug } from '../company-by-address.js';
import { companyEmailKnown, saveCompanySignUp } from '../company-sign-up.js';
import { nextCompanySlug } from '../company-slug.js';
import { auditEvents, companySignUps, organisations, users } from '../schema.js';
import { openTestDb, seedPerson, type OpenTestDb } from './test-db.js';

let t: OpenTestDb;
beforeAll(async () => {
  t = await openTestDb();
});
afterAll(async () => {
  await t.close();
});

it('hides just the closed company and keeps its address, people and emails', async () => {
  const { db } = t;
  const [one, two] = await db
    .insert(organisations)
    .values([
      { name: 'Birch', slug: 'birch' },
      { name: 'Ash', slug: 'ash' },
    ])
    .returning();
  await seedPerson(db, one.id, { email: 'bee@example.test' });
  await seedPerson(db, two.id);
  expect(one.closedAt).toBeNull();
  await db.update(organisations).set({ closedAt: new Date() }).where(eq(organisations.id, one.id));
  expect(await findOrganisationBySlug(db, 'birch')).toBeUndefined();
  expect(await findOrganisationBySlug(db, 'ash')).toMatchObject({ id: two.id });
  expect(await nextCompanySlug(db, 'birch')).toBe('birch-2');
  expect(await companyEmailKnown(db, 'bee@example.test')).toBe(true);
  expect(await db.select().from(users)).toHaveLength(2);
  expect(await db.select().from(auditEvents)).toHaveLength(0);
});

it('leaves a closed company alone when the next sign-up clears expired records', async () => {
  const { db } = t;
  const [closed, open] = await db
    .insert(organisations)
    .values([{ name: 'Pine', closedAt: new Date() }, { name: 'Elm' }])
    .returning();
  for (const org of [closed, open]) {
    const email = org.name.toLowerCase() + '@example.test';
    const personId = await seedPerson(db, org.id, { email });
    await db.insert(companySignUps).values({
      id: crypto.randomUUID(),
      email,
      organisationId: org.id,
      personId,
      name: org.name,
      slug: org.name.toLowerCase(),
      codeHash: 'expired',
      expiresAt: new Date(0),
    });
  }
  await saveCompanySignUp(db, {
    id: crypto.randomUUID(),
    email: 'fir@example.test',
    name: 'Fir',
    slug: 'fir',
    codeHash: 'new',
    lifetimeMs: 60000,
  });
  const rows = await db.select().from(companySignUps);
  expect(rows.map((row) => row.email).sort()).toEqual(['fir@example.test', 'pine@example.test']);
});

it('refuses an already linked subject before sign-in can change their status or groups', async () => {
  const { db } = t;
  for (const closed of [true, false]) {
    const [org] = await db
      .insert(organisations)
      .values({
        name: closed ? 'Oak' : 'Maple',
        closedAt: closed ? new Date() : null,
      })
      .returning();
    const subject = crypto.randomUUID();
    const id = await seedPerson(db, org.id, { externalId: subject });
    if (closed) {
      await expect(findPersonForSignIn(db, subject)).rejects.toThrow(CompanyClosedError);
      await expect(findPersonBySubject(db, subject)).rejects.toThrow(CompanyClosedError);
    } else {
      expect(await findPersonForSignIn(db, subject)).toMatchObject({ id });
      expect(await findPersonBySubject(db, subject)).toMatchObject({ id });
    }
    await markSignedIn(db, id);
    const [person] = await db.select().from(users).where(eq(users.id, id));
    expect(person.status).toBe(closed ? 'invited' : 'active');
  }
});
