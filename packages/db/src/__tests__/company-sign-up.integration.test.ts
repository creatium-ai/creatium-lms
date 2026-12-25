import { eq, sql } from 'drizzle-orm';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  checkCompanySignUp,
  companyEmailKnown,
  confirmCompanySignUp,
  findPersonBySubject,
  firstAdminStanding,
  linkPersonToSubject,
  nextCompanySlug,
  saveCompanySignUp,
} from '../index.js';
import {
  companySignUps,
  companySignUpWrongCodes,
  organisations,
  organisationSetups,
  roleAssignments,
  users,
} from '../schema.js';
import {
  openTestDb,
  seedOrganisation,
  seedPerson,
  sqlStateOf,
  SQLSTATE,
  type OpenTestDb,
} from './test-db.js';

const signUp = {
  id: crypto.randomUUID(),
  email: 'First@example.test',
  name: 'Pine Creek',
  slug: 'pine-creek',
  codeHash: 'a'.repeat(64),
  lifetimeMs: 15 * 60_000,
};
const request = { id: signUp.id, maxTries: 5, role: 'it_admin', displayName: () => 'Sam' };
const provision = vi.fn(() => Promise.resolve());
const callbacks = { verify: (hash: string) => hash === signUp.codeHash, provision };
let t: OpenTestDb;

beforeEach(async () => {
  t = await openTestDb();
  provision.mockClear();
});

afterEach(() => t.close());

it('creates one admin and a finished setup, leaving the first bootstrap admin alone', async () => {
  const organisationId = await seedOrganisation(t.db);
  const userId = await seedPerson(t.db, organisationId, { source: 'bootstrap' });
  await t.db
    .insert(roleAssignments)
    .values({ organisationId, userId, role: 'it_admin', source: 'bootstrap' });
  await saveCompanySignUp(t.db, signUp);

  const confirm = () => confirmCompanySignUp(t.db, request, callbacks);
  expect((await Promise.all([confirm(), confirm()])).sort()).toEqual(['created', 'invalid']);

  const [company] = await t.db
    .select()
    .from(organisations)
    .where(eq(organisations.slug, signUp.slug));
  expect(company.name).toBe('Pine Creek');
  const [person] = await t.db.select().from(users).where(eq(users.organisationId, company.id));
  expect(person.displayName).toBe('Sam');
  expect(provision.mock.calls).toEqual([
    [{ personId: person.id, organisationId: company.id, email: 'first@example.test' }],
  ]);
  expect(await t.db.select().from(companySignUps)).toMatchObject([
    { id: signUp.id, organisationId: company.id, personId: person.id },
  ]);
  // A later request can sign the person in, and never makes a second company.
  const resent = { ...signUp, id: crypto.randomUUID() };
  await saveCompanySignUp(t.db, resent);
  expect(await confirmCompanySignUp(t.db, { ...request, id: resent.id }, callbacks)).toBe(
    'invalid',
  );
  expect(await checkCompanySignUp(t.db, { ...swap, id: resent.id }, callbacks.verify)).toEqual({
    email: 'first@example.test',
    name: signUp.name,
    slug: signUp.slug,
    known: true,
    guessed: false,
  });
  // Setup is still to do, so the first visit opens it. The install is in use all the same.
  expect(await t.db.select().from(organisationSetups)).toHaveLength(0);
  expect(await firstAdminStanding(t.db)).toEqual({ kind: 'taken' });
  expect(await t.db.select().from(roleAssignments)).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ organisationId, userId, role: 'it_admin', source: 'bootstrap' }),
      expect.objectContaining({
        organisationId: company.id,
        userId: person.id,
        role: 'it_admin',
        orgUnitId: null,
      }),
    ]),
  );
  expect(await linkPersonToSubject(t.db, { email: signUp.email, subject: 'pine-owner' })).toBe(
    true,
  );
  expect(await findPersonBySubject(t.db, 'pine-owner')).toMatchObject({
    organisationId: company.id,
    roles: ['it_admin'],
    status: 'active',
  });
});

it('checks the whole install again after issuing the code, even for deactivated people', async () => {
  expect(await companyEmailKnown(t.db, signUp.email)).toBe(false);
  await saveCompanySignUp(t.db, signUp);
  await seedOrganisation(t.db);
  await seedPerson(t.db, await seedOrganisation(t.db), {
    email: 'first@example.test',
    status: 'deactivated',
    deactivatedAt: new Date(),
  });
  expect(await companyEmailKnown(t.db, signUp.email)).toBe(true);
  expect(await confirmCompanySignUp(t.db, request, callbacks)).toBe('invalid');
  expect(provision).not.toHaveBeenCalled();
  expect(await t.db.select().from(organisations)).toHaveLength(2);
});

it('keeps the try count on each request and rejects a code from a different request', async () => {
  await saveCompanySignUp(t.db, signUp);
  const wrong = () => confirmCompanySignUp(t.db, request, { ...callbacks, verify: () => false });
  await Promise.all(Array.from({ length: 8 }, wrong));
  expect(await t.db.select().from(companySignUps)).toMatchObject([{ tries: 5 }]);
  expect(await confirmCompanySignUp(t.db, request, callbacks)).toBe('invalid');
  const id = crypto.randomUUID();
  await saveCompanySignUp(t.db, {
    ...signUp,
    id,
    email: 'first@example.test',
    codeHash: 'b'.repeat(64),
  });
  const rows = await t.db
    .select({ id: companySignUps.id, tries: companySignUps.tries })
    .from(companySignUps);
  expect(rows).toEqual(
    expect.arrayContaining([
      { id: signUp.id, tries: 5 },
      { id, tries: 0 },
    ]),
  );
  expect(await confirmCompanySignUp(t.db, request, callbacks)).toBe('invalid');
  expect(await checkCompanySignUp(t.db, { ...swap, id }, callbacks.verify)).toBeUndefined();
  expect(await confirmCompanySignUp(t.db, { ...request, id }, callbacks)).toBe('invalid');
  expect(provision).not.toHaveBeenCalled();
});

it('retires only the other requests for this email when a company is created', async () => {
  const sibling = { ...signUp, id: crypto.randomUUID(), slug: 'elm', email: 'first@example.test' };
  const unrelated = { ...signUp, id: crypto.randomUUID(), email: 'other@example.test' };
  await saveCompanySignUp(t.db, signUp);
  await saveCompanySignUp(t.db, sibling);
  await saveCompanySignUp(t.db, unrelated);
  expect(
    await checkCompanySignUp(t.db, { ...swap, id: sibling.id }, callbacks.verify),
  ).toMatchObject({ known: false });
  expect(await confirmCompanySignUp(t.db, request, callbacks)).toBe('created');

  const rows = await t.db.select({ id: companySignUps.id }).from(companySignUps);
  expect(rows.map(({ id }) => id).sort()).toEqual([signUp.id, unrelated.id].sort());
  const byProof = { provision, verify: (hash: string) => hash === PROOF_HASH };
  expect(await confirmCompanySignUp(t.db, { ...request, id: sibling.id }, byProof)).toBe('invalid');
  expect(provision).toHaveBeenCalledTimes(1);
  expect(await t.db.select().from(organisations)).toMatchObject([{ slug: signUp.slug }]);
});

it('refuses expired codes and clears old rows on the next request', async () => {
  const before = Date.now();
  await saveCompanySignUp(t.db, signUp);
  const [row] = await t.db.select().from(companySignUps);
  expect(row.expiresAt.getTime()).toBeGreaterThanOrEqual(before + 900_000);
  expect(row.expiresAt.getTime()).toBeLessThanOrEqual(Date.now() + 900_000);
  await t.db.update(companySignUps).set({ expiresAt: sql`now()` });
  expect(await confirmCompanySignUp(t.db, request, callbacks)).toBe('invalid');
  expect(provision).not.toHaveBeenCalled();
  const id = crypto.randomUUID();
  await saveCompanySignUp(t.db, { ...signUp, id, email: 'second@example.test' });
  expect(await t.db.select().from(companySignUps)).toMatchObject([{ id }]);
});

it('restores both requests on a sign-in refusal and allows the final try again', async () => {
  await saveCompanySignUp(t.db, signUp);
  await t.db.update(companySignUps).set({ tries: 4 });
  const sibling = { ...signUp, id: crypto.randomUUID(), slug: 'elm' };
  await saveCompanySignUp(t.db, sibling);
  provision.mockRejectedValueOnce(new Error('refused'));
  await expect(confirmCompanySignUp(t.db, request, callbacks)).rejects.toThrow('refused');
  expect(await t.db.select().from(organisations)).toHaveLength(0);
  expect(await t.db.select().from(users)).toHaveLength(0);
  expect(await t.db.select().from(organisationSetups)).toHaveLength(0);
  const rows = await t.db.select().from(companySignUps).orderBy(companySignUps.tries);
  expect(rows).toMatchObject([
    { id: sibling.id, tries: 0, personId: null },
    { id: signUp.id, tries: 4, personId: null },
  ]);
  expect(await confirmCompanySignUp(t.db, request, callbacks)).toBe('created');
  expect(await t.db.select().from(organisations)).toHaveLength(1);
});

it('honours an optional company cap, including organisations without slugs', async () => {
  await seedOrganisation(t.db);
  await saveCompanySignUp(t.db, signUp);
  expect(await confirmCompanySignUp(t.db, { ...request, maxCompanies: 1 }, callbacks)).toBe('full');
  expect(provision).not.toHaveBeenCalled();
  expect(await confirmCompanySignUp(t.db, request, callbacks)).toBe('created');
});

it('hands on how many companies there are with the new one, where there is a limit', async () => {
  await seedOrganisation(t.db);
  await saveCompanySignUp(t.db, signUp);
  await confirmCompanySignUp(t.db, { ...request, maxCompanies: 5 }, callbacks);
  expect(provision).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ companies: 2 }));
});

it('finds the first gap in suffixes, and handles an address taken before confirmation', async () => {
  expect(await nextCompanySlug(t.db, signUp.slug)).toBe('pine-creek');
  await saveCompanySignUp(t.db, signUp);
  const long = 'a'.repeat(37) + '-bc';
  await t.db
    .insert(organisations)
    .values(
      ['pine-creek', 'pine-creek-2', 'pine-creek-4', long].map((slug) => ({ name: slug, slug })),
    );
  expect(await nextCompanySlug(t.db, signUp.slug)).toBe('pine-creek-3');
  expect(await nextCompanySlug(t.db, long)).toBe('a'.repeat(37) + '-2');
  expect(await confirmCompanySignUp(t.db, request, callbacks)).toEqual({ taken: 'pine-creek' });
  expect(provision).not.toHaveBeenCalled();
  expect(await t.db.select().from(users)).toHaveLength(0);
});

it('ties the completed record to a person in that organisation and deletes it with them', async () => {
  const organisationId = await seedOrganisation(t.db);
  const elsewhere = await seedOrganisation(t.db);
  const personId = await seedPerson(t.db, organisationId);
  await saveCompanySignUp(t.db, signUp);
  const set = (organisationId: string | null) =>
    t.db.update(companySignUps).set({ organisationId, personId });
  expect(await sqlStateOf(set(null))).toBe(SQLSTATE.check);
  expect(await sqlStateOf(set(elsewhere))).toBe(SQLSTATE.foreignKey);
  await set(organisationId);
  await t.db.delete(users).where(eq(users.id, personId));
  expect(await t.db.select().from(companySignUps)).toEqual([]);
});

it('continues a numbered suggestion when another company claimed it during sign-up', async () => {
  await t.db
    .insert(organisations)
    .values(['birch', 'birch-2', 'birch-3'].map((slug) => ({ slug, name: slug })));
  expect(await nextCompanySlug(t.db, 'birch-2')).toBe('birch-4');
  expect(await nextCompanySlug(t.db, 'birch-7')).toBe('birch-7');
});

it('rolls back the whole company if another person claims the email while it is being created', async () => {
  // PGlite has one connection. Add the competing person after the email check, with the same timing
  // as a directory import finishing before our transaction commits.
  const other = await seedOrganisation(t.db);
  await saveCompanySignUp(t.db, signUp);
  await t.db.execute(sql`
    create function new_directory_member() returns trigger language plpgsql as $$
    begin
      insert into users (organisation_id,email)
      select id, 'first@example.test' from organisations where id <> new.organisation_id;
      return new;
    end $$;`);
  await t.db.execute(sql`create trigger joined_directory after insert on role_assignments
    for each row execute function new_directory_member();
  `);
  expect(await confirmCompanySignUp(t.db, request, callbacks)).toBe('invalid');
  expect(await t.db.select().from(organisations)).toMatchObject([{ id: other }]);
  expect(await t.db.select().from(roleAssignments)).toHaveLength(0);
});

const PROOF_HASH = 'b'.repeat(64);
const swap = {
  id: signUp.id,
  maxTries: 5,
  lifetimeMs: signUp.lifetimeMs,
  codeHash: PROOF_HASH,
};

it('trades a right code for the proof once, and the old code is gone everywhere', async () => {
  await saveCompanySignUp(t.db, signUp);
  const check = () => checkCompanySignUp(t.db, swap, callbacks.verify);

  const both = await Promise.all([check(), check()]);
  expect(both.filter(Boolean)).toEqual([
    {
      email: 'first@example.test',
      name: signUp.name,
      slug: signUp.slug,
      known: false,
      guessed: false,
    },
  ]);
  expect(await confirmCompanySignUp(t.db, request, callbacks)).toBe('invalid');
  const byProof = { provision, verify: (hash: string) => hash === PROOF_HASH };
  expect(await confirmCompanySignUp(t.db, request, byProof)).toBe('created');
  expect(await check()).toBeUndefined();
});

it('counts a wrong check like a wrong confirmation, and gives a right one fresh time', async () => {
  await saveCompanySignUp(t.db, signUp);
  for (let i = 0; i < 4; i++) {
    expect(await checkCompanySignUp(t.db, swap, () => false)).toBeUndefined();
  }
  expect(await t.db.select().from(companySignUps)).toMatchObject([{ tries: 4 }]);
  const soon = new Date(Date.now() + 60_000);
  await t.db.update(companySignUps).set({ expiresAt: soon });
  expect(await checkCompanySignUp(t.db, swap, callbacks.verify)).toMatchObject({ guessed: false });
  const [row] = await t.db.select().from(companySignUps);
  expect(row).toMatchObject({ tries: 0, codeHash: PROOF_HASH });
  expect(row.expiresAt.getTime()).toBeGreaterThan(soon.getTime());
});

it('takes no code that is spent, too old, or for an email of a closed company', async () => {
  const check = () => checkCompanySignUp(t.db, swap, callbacks.verify);
  await saveCompanySignUp(t.db, signUp);
  await t.db.update(companySignUps).set({ tries: 5 });
  expect(await check()).toBeUndefined();
  await t.db.update(companySignUps).set({ tries: 0, expiresAt: new Date(0) });
  expect(await check()).toBeUndefined();
  await saveCompanySignUp(t.db, signUp);
  const organisationId = await seedOrganisation(t.db);
  await seedPerson(t.db, organisationId, { email: 'first@example.test' });
  await t.db.update(organisations).set({ closedAt: new Date() });
  expect(await check()).toBeUndefined();
  // In an open company as well, they can still sign in to that one.
  await seedPerson(t.db, await seedOrganisation(t.db), { email: 'first@example.test' });
  expect(await check()).toMatchObject({ known: true });
});

it('says that the email is known only for a right code, and makes nothing for them', async () => {
  await saveCompanySignUp(t.db, signUp);
  await seedPerson(t.db, await seedOrganisation(t.db), { email: 'first@example.test' });
  expect(await checkCompanySignUp(t.db, swap, () => false)).toBeUndefined();
  expect(await checkCompanySignUp(t.db, swap, callbacks.verify)).toEqual({
    email: 'first@example.test',
    name: signUp.name,
    slug: signUp.slug,
    known: true,
    guessed: false,
  });
  expect(await checkCompanySignUp(t.db, swap, callbacks.verify)).toBeUndefined();
  const byProof = { provision, verify: (hash: string) => hash === PROOF_HASH };
  expect(await confirmCompanySignUp(t.db, request, byProof)).toBe('invalid');
  expect(provision).not.toHaveBeenCalled();
  expect(await t.db.select().from(organisations)).toHaveLength(1);
});

/** A new code each time, and wrong ones typed for it. */
async function typeWrong(times: number, email = signUp.email): Promise<void> {
  for (let typed = 0; typed < times; typed++) {
    const id = crypto.randomUUID();
    await saveCompanySignUp(t.db, { ...signUp, id, email });
    expect(await checkCompanySignUp(t.db, { ...swap, id }, () => false)).toBeUndefined();
  }
}

async function typeRight(email = signUp.email) {
  const id = crypto.randomUUID();
  await saveCompanySignUp(t.db, { ...signUp, id, email });
  return checkCompanySignUp(t.db, { ...swap, id }, callbacks.verify);
}

it('shares the daily count across live requests, checks, confirmations and resends', async () => {
  const other = { ...signUp, id: crypto.randomUUID(), email: 'FIRST@example.test' };
  await saveCompanySignUp(t.db, signUp);
  await saveCompanySignUp(t.db, other);
  const wrongCheck = () => checkCompanySignUp(t.db, swap, () => false);
  const wrongConfirm = () =>
    confirmCompanySignUp(t.db, { ...request, id: other.id }, { ...callbacks, verify: () => false });
  await Promise.all([
    ...Array.from({ length: 5 }, wrongCheck),
    ...Array.from({ length: 4 }, wrongConfirm),
  ]);
  expect(await t.db.select().from(companySignUpWrongCodes)).toHaveLength(9);
  expect(await typeRight()).toMatchObject({ guessed: false });
  // A right code neither resets the daily count nor ends the other request.
  expect(await wrongConfirm()).toBe('invalid');
  expect(await typeRight()).toMatchObject({ guessed: true });
  expect(await typeRight('second@example.test')).toMatchObject({ guessed: false });
  const kept = JSON.stringify(await t.db.select().from(companySignUpWrongCodes));
  expect(kept).not.toContain('example.test');
});

it('forgets a wrong code after a day, and removes it with the next request', async () => {
  await typeWrong(10);
  const hoursAgo = (hours: number) => new Date(Date.now() - hours * 3_600_000);
  await t.db.update(companySignUpWrongCodes).set({ typedAt: hoursAgo(23) });
  expect(await typeRight()).toMatchObject({ guessed: true });
  await t.db.update(companySignUpWrongCodes).set({ typedAt: hoursAgo(25) });
  expect(await typeRight()).toMatchObject({ guessed: false });
  expect(await t.db.select().from(companySignUpWrongCodes)).toEqual([]);
});
