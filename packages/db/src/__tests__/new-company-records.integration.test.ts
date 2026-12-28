import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { confirmCompanySignUp, createLms, saveCompanySignUp } from '../index.js';
import { auditEvents, organisations, users } from '../schema.js';
import { openTestDb, type OpenTestDb } from './test-db.js';

const EMAIL = 'first@example.test';
const SIGN_UP = { id: crypto.randomUUID(), email: EMAIL, name: 'Pine Creek', slug: 'pine-creek' };
const IT_ADMIN = { role: 'it_admin' };

let t: OpenTestDb;
beforeEach(async () => {
  t = await openTestDb();
});
afterEach(() => t.close());

const recorded = async () =>
  (await t.db.select().from(auditEvents))
    .map(({ organisationId, actorType, actorId, requestId, action, targetId, details }) => ({
      by: { organisationId, actorType, actorId, requestId },
      change: [action, targetId, details],
    }))
    .sort((a, b) => String(a.change[0]).localeCompare(String(b.change[0])));

async function newCompany(slug: string) {
  const [{ id }] = await t.db.select().from(organisations).where(eq(organisations.slug, slug));
  const [person] = await t.db.select().from(users).where(eq(users.organisationId, id));
  return { id, personId: person.id };
}

const changesOf = ({ id, personId }: { id: string; personId: string }) => [
  ['organisation.created', id, {}],
  ['person.created', personId, {}],
  ['role.given', personId, IT_ADMIN],
];

describe('a company that signs itself up', () => {
  const confirm = (provision = () => Promise.resolve()) =>
    confirmCompanySignUp(
      t.db,
      { id: SIGN_UP.id, maxTries: 5, role: 'it_admin', displayName: () => 'Sam' },
      { verify: () => true, provision },
    );
  beforeEach(() =>
    saveCompanySignUp(t.db, { ...SIGN_UP, codeHash: 'a'.repeat(64), lifetimeMs: 60_000 }),
  );

  it('starts its log with itself, its first person and their role', async () => {
    expect(await confirm()).toBe('created');

    const company = await newCompany(SIGN_UP.slug);
    const by = {
      organisationId: company.id,
      actorType: 'person',
      actorId: null,
      requestId: null,
    };
    expect(await recorded()).toEqual(changesOf(company).map((change) => ({ by, change })));
  });

  it('leaves no record when no account could be made, nor when the code is used again', async () => {
    await expect(confirm(() => Promise.reject(new Error('no answer')))).rejects.toThrow(
      'no answer',
    );
    expect(await recorded()).toEqual([]);

    await confirm();
    expect(await confirm()).toBe('invalid');
    expect(await recorded()).toHaveLength(3);
  });
});

it('has the same three records for an LMS someone makes beside their own, under their name', async () => {
  await createLms(t.db, {
    account: { subject: 'subject', email: EMAIL, displayName: 'Sam' },
    name: SIGN_UP.name,
    slug: SIGN_UP.slug,
    role: 'it_admin',
    requestId: 'request-1',
    maxPerAccount: 3,
  });

  const company = await newCompany(SIGN_UP.slug);
  const by = {
    organisationId: company.id,
    actorType: 'person',
    actorId: company.personId,
    requestId: 'request-1',
  };
  expect(await recorded()).toEqual(changesOf(company).map((change) => ({ by, change })));
});
