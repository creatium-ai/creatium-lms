import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { seedCompanyPolicy } from '../../__tests__/company-policy-seeds.js';
import { auditAbout, seedActor } from '../../__tests__/people.js';
import {
  openTestDb,
  seedOrganisation,
  seedPerson,
  type OpenTestDb,
} from '../../__tests__/test-db.js';
import { type PeopleActor } from '../../people/types.js';
import { companyArrivals } from '../../schema.js';
import {
  acceptCompanyPolicy,
  listMyPolicies,
  openCompanyPolicy,
  readMyPolicy,
  type PolicyReader,
} from '../mine.js';
import { countPolicyPeople, listPolicyPeople, recordPolicyPeopleExport } from '../people.js';
import { findCompanyPolicy } from '../read.js';
import { madePolicy, save, TEXT } from './seeds.js';

let t: OpenTestDb;
let admin: PeopleActor;
let org: string;
let asha: PolicyReader;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());
beforeEach(async () => {
  org = await seedOrganisation(t.db);
  admin = await seedActor(t.db, org, 'it_admin');
  asha = { organisationId: org, userId: await seedPerson(t.db, org, { displayName: 'Asha' }) };
});

const accept = (policyId: string, version = 1, reader = asha) =>
  acceptCompanyPolicy(t.db, reader, { policyId, version });
const open = (reader = asha) => openCompanyPolicy(t.db, reader);

describe('what a person has to accept', () => {
  it('is nothing without a published policy that must be accepted', async () => {
    await madePolicy(t.db, admin, { publish: false });
    await madePolicy(t.db, admin, { mustAccept: false });
    expect(await open()).toEqual({ policy: null, left: 0 });
  });

  it('comes one after the other, in the order they were made', async () => {
    const first = await madePolicy(t.db, admin, { title: 'First' });
    const second = await madePolicy(t.db, admin, {
      title: 'Second',
      content: { kind: 'link', url: 'https://example.test/rules' },
    });
    expect(await open()).toEqual({
      policy: { id: first.id, title: 'First', version: 1, content: TEXT('Be kind.') },
      left: 2,
    });
    expect(await accept(first.id)).toBe('accepted');
    expect(await open()).toMatchObject({ policy: { id: second.id }, left: 1 });
    await accept(second.id);
    expect(await open()).toEqual({ policy: null, left: 0 });
    // Another person is still asked for both.
    const other = { organisationId: org, userId: admin.id };
    expect(await open(other)).toMatchObject({ left: 2 });
  });

  it('comes again with a version that has to be accepted again, and only then', async () => {
    const policy = await madePolicy(t.db, admin);
    await accept(policy.id);
    await save(t.db, admin, policy, { content: TEXT('Two'), acceptAgain: false });
    expect(await open()).toMatchObject({ policy: null });
    const now = (await findCompanyPolicy(t.db, org, policy.id))!;
    await save(t.db, admin, now, { content: TEXT('Three'), acceptAgain: true });
    expect(await open()).toMatchObject({ policy: { version: 3, content: TEXT('Three') } });
  });

  it('is nothing while a move finishes, when no answer could be kept', async () => {
    await madePolicy(t.db, admin);
    const arrival = { organisationId: org, adminId: admin.id, origin: 'https://old.example.test' };
    const sealed = { sealedKey: 'sealed', sealedWith: 'key', counts: {}, files: 0, bytes: 0 };
    const step = 'finishing';
    await t.db.insert(companyArrivals).values({ ...arrival, ...sealed, company: 'Oak', step });
    expect(await open()).toEqual({ policy: null, left: 0 });
  });
});

describe('accepting', () => {
  it('keeps the first time, however often it is sent', async () => {
    const { id } = await madePolicy(t.db, admin);
    await accept(id);
    const [first] = await listMyPolicies(t.db, asha);
    expect(await accept(id)).toBe('accepted');
    expect(await listMyPolicies(t.db, asha)).toEqual([first]);
    expect(first).toMatchObject({ id, acceptedVersion: 1, acceptedAt: expect.any(Date) });
  });

  it('is refused for words the person has not read, a draft and another company', async () => {
    const policy = await madePolicy(t.db, admin);
    await save(t.db, admin, policy, { content: TEXT('Two'), acceptAgain: true });
    expect(await accept(policy.id, 1)).toBe('changed');
    expect(await accept(policy.id, 3)).toBe('changed');
    const draft = await madePolicy(t.db, admin, { publish: false });
    expect(await accept(draft.id, 0)).toBe('not_found');
    const elsewhere = await seedOrganisation(t.db);
    const stranger = { organisationId: elsewhere, userId: await seedPerson(t.db, elsewhere) };
    expect(await accept(policy.id, 2, stranger)).toBe('not_found');
    expect(await listMyPolicies(t.db, stranger)).toEqual([]);
  });
});

it('lets a person read published policies later, and no draft', async () => {
  const policy = await madePolicy(t.db, admin);
  const draft = await madePolicy(t.db, admin, { publish: false });
  await accept(policy.id);
  await save(t.db, admin, policy, { content: TEXT('Two'), acceptAgain: false });
  expect(await listMyPolicies(t.db, asha)).toMatchObject([{ id: policy.id, acceptedVersion: 1 }]);
  expect(await readMyPolicy(t.db, org, policy.id)).toEqual({
    title: 'Code of conduct',
    version: 2,
    content: TEXT('Two'),
  });
  expect(await readMyPolicy(t.db, org, draft.id)).toBeUndefined();
});

describe('who accepted it', () => {
  it('counts and lists the people who can sign in, by name, page by page', async () => {
    const zoe = await seedPerson(t.db, org, { displayName: 'Zoe' });
    const left = await seedPerson(t.db, org, { status: 'deactivated', deactivatedAt: new Date() });
    const policyId = await seedCompanyPolicy(t.db, org, { acceptedBy: [asha.userId, left] });
    const of = { organisationId: org, policyId };
    expect(await findCompanyPolicy(t.db, org, policyId)).toMatchObject({ accepted: 1, people: 3 });
    const yes = await listPolicyPeople(t.db, of, { accepted: true, limit: 10 });
    expect(yes.people).toMatchObject([
      { id: asha.userId, name: 'Asha', acceptedVersion: 1, acceptedAt: expect.any(Date) },
    ]);
    expect(await countPolicyPeople(t.db, of, false)).toBe(2);
    const seen: string[] = [];
    let after;
    do {
      const page = await listPolicyPeople(t.db, of, { limit: 1, after });
      seen.push(...page.people.map(({ id }) => id));
      after = page.next ?? undefined;
    } while (after);
    expect(seen).toHaveLength(3);
    expect(new Set(seen)).toEqual(new Set([asha.userId, admin.id, zoe]));
  });

  it('is nobody when another company asks', async () => {
    const policyId = await seedCompanyPolicy(t.db, org, { acceptedBy: [asha.userId] });
    const elsewhere = await seedOrganisation(t.db);
    await seedPerson(t.db, elsewhere);
    const of = { organisationId: elsewhere, policyId };
    expect(await listPolicyPeople(t.db, of, { limit: 10 })).toEqual({ people: [], next: null });
    expect(await countPolicyPeople(t.db, of, undefined)).toBe(0);
  });

  it('is in the audit log once it is a file', async () => {
    const policyId = await seedCompanyPolicy(t.db, org);
    await recordPolicyPeopleExport(t.db, admin, policyId, 2);
    expect(await auditAbout(t.db, policyId)).toMatchObject([
      { action: 'company_policy.people_exported', details: { lines: '2' } },
    ]);
  });
});

it('finds published policies by words in the title or the text', async () => {
  const pay = await madePolicy(t.db, admin, {
    title: 'Travel',
    content: TEXT('Who pays a hotel.'),
  });
  const linked = { kind: 'link', url: 'https://example.test/hotel' } as const;
  await madePolicy(t.db, admin, { title: 'Hotel list', content: linked });
  await madePolicy(t.db, admin, { title: 'Hotel draft', publish: false });
  const find = async (words: string) =>
    (await listMyPolicies(t.db, asha, words)).map(({ title }) => title);
  expect(await find('HOTEL')).toEqual(['Travel', 'Hotel list']);
  expect(await find('travel')).toEqual(['Travel']);
  expect(await find('example')).toEqual([]);
  await save(t.db, admin, pay, { content: TEXT('Nobody.'), acceptAgain: false });
  expect(await find('hotel')).toEqual(['Hotel list']);
});
