import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { checkCompanySignUp, saveCompanySignUp } from '../company-sign-up.js';
import { confirmDomainJoin, saveDomainJoin } from '../domain-join.js';
import {
  domainJoinCodes,
  domainJoinDomains,
  domainJoinSettings,
  organisations,
  users,
} from '../schema.js';
import { openTestDb, seedPerson, type OpenTestDb } from './test-db.js';

let t: OpenTestDb;
let organisationId: string;
const slug = 'north-coast';
const email = 'sam@school.example';
const codeHash = 'a'.repeat(64);
const ask = async (address = email) => {
  const id = crypto.randomUUID();
  const name = await saveDomainJoin(t.db, {
    slug,
    email: address,
    id,
    codeHash,
    lifetimeMs: 60000,
  });
  return { name, id };
};
const confirm = (id: string, right = true, company = slug) =>
  confirmDomainJoin(
    t.db,
    { id, slug: company, maxTries: 5 },
    {
      verify: (hash) => right && hash === codeHash,
      displayName: () => 'Sam',
      provision: async () => true,
    },
  );

beforeEach(async () => {
  t = await openTestDb();
  const [org] = await t.db.insert(organisations).values({ name: 'North', slug }).returning();
  organisationId = org.id;
  await t.db.insert(domainJoinSettings).values({ organisationId, enabled: true, version: 1 });
  await t.db.insert(domainJoinDomains).values({ organisationId, domain: 'school.example' });
});
afterEach(() => t.close());

it('requires an exact domain, then spends each code only in the company that sent it', async () => {
  expect((await ask('sam@sub.school.example')).name).toBeUndefined();
  expect((await ask('sam@otherschool.example')).name).toBeUndefined();
  const { id, name } = await ask();
  expect(name).toBe('North');
  expect(await t.db.select().from(users)).toEqual([]);
  expect(await confirm(id, true, 'other-company')).toBeUndefined();
  expect(await confirm(id, false)).toBeUndefined();
  expect(await confirm(id)).toEqual({ outcome: 'created', email });
  expect(await confirm(id)).toBeUndefined();
  expect(await t.db.select().from(domainJoinCodes)).toEqual([]);
});

it('invalidates old codes even when a switch is turned back on', async () => {
  const { id } = await ask();
  await t.db.update(domainJoinSettings).set({ enabled: false, version: 2 });
  expect((await ask()).name).toBeUndefined();
  await t.db.update(domainJoinSettings).set({ enabled: true, version: 3 });
  expect(await confirm(id)).toBeUndefined();
  expect(await t.db.select().from(users)).toEqual([]);
});

it('stops a code after five tries without shutting its owner out of the next one', async () => {
  for (let round = 0; round < 3; round++) {
    const { id } = await ask();
    for (let n = 0; n < 5; n++) {
      expect(await confirm(id, false)).toBeUndefined();
    }
    expect(await confirm(id)).toBeUndefined();
  }
  expect(await t.db.select().from(users)).toEqual([]);
  expect(await confirm((await ask()).id)).toEqual({ outcome: 'created', email });
});

it('refuses expired codes and cleans them up on the next request', async () => {
  const { id } = await ask();
  await t.db.update(domainJoinCodes).set({ expiresAt: new Date(0) });
  expect(await confirm(id)).toBeUndefined();
  await ask();
  expect(await t.db.$count(domainJoinCodes, eq(domainJoinCodes.id, id))).toBe(0);
});

it('retires the code without adding anyone when the sign-in account is protected', async () => {
  const { id } = await ask();
  const answer = await confirmDomainJoin(
    t.db,
    { id, slug, maxTries: 5 },
    {
      verify: () => true,
      displayName: () => 'Sam',
      provision: async () => false,
    },
  );
  expect(answer).toEqual({ outcome: 'unavailable', email });
  expect(await t.db.select().from(users)).toEqual([]);
  expect(await confirm(id)).toBeUndefined();
});

it('never trades a learner code for a new company or a company code for a seat', async () => {
  const { id } = await ask();
  const check = (key: string) =>
    checkCompanySignUp(t.db, { id: key, maxTries: 5, lifetimeMs: 60_000, codeHash }, () => true);
  expect(await check(id)).toBeUndefined();
  const company = crypto.randomUUID();
  await saveCompanySignUp(t.db, {
    id: company,
    slug: 'another-company',
    email,
    name: 'New School',
    codeHash,
    lifetimeMs: 60_000,
  });
  expect(await confirm(company)).toBeUndefined();
  expect(await check(company)).toMatchObject({ known: false, guessed: false });
  expect(await confirm(id)).toEqual({ outcome: 'created', email });
  expect(await t.db.$count(organisations)).toBe(1);
});

it('retires all resends together when two different codes arrive at once', async () => {
  const first = await ask();
  const second = await ask();
  const answers = await Promise.all([confirm(first.id), confirm(second.id)]);
  expect(answers.map((answer) => answer?.outcome).sort()).toEqual(['created', undefined]);
  expect(await t.db.$count(users)).toBe(1);
  expect(await t.db.$count(domainJoinCodes)).toBe(0);
});

it('does not send a code to an address that belongs only to a closed LMS', async () => {
  const [closed] = await t.db
    .insert(organisations)
    .values({ name: 'Former school', closedAt: new Date() })
    .returning();
  await seedPerson(t.db, closed.id, { email });
  expect((await ask()).name).toBeUndefined();
  expect(await t.db.$count(domainJoinCodes)).toBe(0);
});
