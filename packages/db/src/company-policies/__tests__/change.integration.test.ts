import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { auditAbout, seedActor } from '../../__tests__/people.js';
import {
  constraintOf,
  openTestDb,
  seedOrganisation,
  sqlStateOf,
  type OpenTestDb,
} from '../../__tests__/test-db.js';
import { nameParties } from '../../audit-log/parties.js';
import { type PeopleActor } from '../../people/types.js';
import { companyPolicies, companyPolicyAcceptances, companyPolicyVersions } from '../../schema.js';
import { type StoredPageDoc } from '../../schema/lesson-pages.js';
import { changeCompanyPolicy, createCompanyPolicy } from '../change.js';
import { deleteCompanyPolicyDraft } from '../delete.js';
import { acceptCompanyPolicy, listMyPolicies, openCompanyPolicy, readMyPolicy } from '../mine.js';
import { findCompanyPolicy, listCompanyPolicies } from '../read.js';
import { pageOfPolicyText } from '../same-words.js';
import { type CompanyPolicyRow } from '../types.js';
import { LIMIT, madePolicy, newPolicy, RULES, save, TEXT } from './seeds.js';

let t: OpenTestDb;
let admin: PeopleActor;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());
beforeEach(async () => {
  admin = await seedActor(t.db, await seedOrganisation(t.db), 'it_admin');
});

const versionsOf = (id: string) =>
  t.db
    .select({ version: companyPolicyVersions.version, body: companyPolicyVersions.body })
    .from(companyPolicyVersions)
    .where(eq(companyPolicyVersions.policyId, id))
    .orderBy(companyPolicyVersions.version);
const now = (id: string) => findCompanyPolicy(t.db, admin.organisationId, id);

describe('a new policy', () => {
  it('is a draft without a version until it is published', async () => {
    const draft = await madePolicy(t.db, admin, { publish: false });
    expect(draft).toMatchObject({ version: 0, publishedAt: null, revision: 0 });
    expect(await versionsOf(draft.id)).toEqual([]);
    const published = await save(t.db, admin, draft, {});
    expect(published).toMatchObject({
      ok: true,
      policy: { version: 1, revision: 1, publishedAt: expect.any(Date) },
    });
    expect(await versionsOf(draft.id)).toEqual([{ version: 1, body: 'Be kind.' }]);
  });

  it('stays a draft while it is only saved', async () => {
    const draft = await madePolicy(t.db, admin, { publish: false });
    const saved = await save(t.db, admin, draft, { title: 'Rules', publish: false });
    expect(saved).toMatchObject({ ok: true, policy: { title: 'Rules', version: 0, revision: 1 } });
  });

  it('is made once for one key, and refused when the same key asks for another', async () => {
    const asked = newPolicy();
    const first = await createCompanyPolicy(t.db, admin, RULES, asked);
    expect(await createCompanyPolicy(t.db, admin, RULES, asked)).toEqual(first);
    const other = await createCompanyPolicy(t.db, admin, RULES, { ...asked, title: 'Other' });
    expect(other).toEqual({ ok: false, refused: 'made_otherwise' });
    expect(await listCompanyPolicies(t.db, admin.organisationId)).toHaveLength(1);
  });

  it('is published when a lost draft is sent again to be published', async () => {
    const asked = newPolicy({ publish: false });
    const draft = await createCompanyPolicy(t.db, admin, RULES, asked);
    const again = await createCompanyPolicy(t.db, admin, RULES, { ...asked, publish: true });
    expect(draft).toMatchObject({ ok: true, policy: { version: 0 } });
    expect(again).toMatchObject({
      ok: true,
      policy: { version: 1, publishedAt: expect.any(Date) },
    });
    expect(await createCompanyPolicy(t.db, admin, RULES, { ...asked, publish: true })).toEqual(
      again,
    );
    const [{ id }] = await listCompanyPolicies(t.db, admin.organisationId);
    expect(await versionsOf(id)).toEqual([{ version: 1, body: 'Be kind.' }]);
  });

  it('does not publish a draft that was changed since its answer was lost', async () => {
    const asked = newPolicy({ publish: false });
    const made = await createCompanyPolicy(t.db, admin, RULES, asked);
    const draft = (made as { policy: CompanyPolicyRow }).policy;
    await save(t.db, admin, draft, { title: 'Rules', publish: false });
    expect(await createCompanyPolicy(t.db, admin, RULES, { ...asked, publish: true })).toEqual({
      ok: false,
      refused: 'made_otherwise',
    });
    expect(await now(draft.id)).toMatchObject({ title: 'Rules', version: 0 });
  });

  it('is refused over the limit, and for someone who may not', async () => {
    for (let at = 0; at < LIMIT; at++) {
      await madePolicy(t.db, admin);
    }
    expect(await createCompanyPolicy(t.db, admin, RULES, newPolicy())).toEqual({
      ok: false,
      refused: 'too_many',
    });
    const manager = await seedActor(t.db, await seedOrganisation(t.db), 'admin');
    expect(await createCompanyPolicy(t.db, manager, RULES, newPolicy())).toEqual({
      ok: false,
      refused: 'not_allowed',
    });
  });
});

describe('new words of a published policy', () => {
  it('are a new version, and what people accepted counts only when the admin says so', async () => {
    const policy = await madePolicy(t.db, admin);
    const reader = { organisationId: admin.organisationId, userId: admin.id };
    await acceptCompanyPolicy(t.db, reader, { policyId: policy.id, version: 1 });
    const second = await save(t.db, admin, policy, { content: TEXT('Two'), acceptAgain: false });
    expect(second).toMatchObject({ ok: true, policy: { version: 2, accepted: 1, people: 1 } });
    const third = await save(t.db, admin, (await now(policy.id))!, {
      content: TEXT('Three'),
      acceptAgain: true,
    });
    expect(third).toMatchObject({ ok: true, policy: { version: 3, accepted: 0, people: 1 } });
    expect(await versionsOf(policy.id)).toEqual([
      { version: 1, body: 'Be kind.' },
      { version: 2, body: 'Two' },
      { version: 3, body: 'Three' },
    ]);
    const kept = await t.db
      .select()
      .from(companyPolicyAcceptances)
      .where(eq(companyPolicyAcceptances.policyId, policy.id));
    expect(kept).toMatchObject([{ version: 1, userId: admin.id }]);
  });

  it('need the answer whether people have to accept them again', async () => {
    const policy = await madePolicy(t.db, admin);
    const refused = { ok: false, refused: 'say_accept_again' };
    expect(await save(t.db, admin, policy, { content: TEXT('Two') })).toEqual(refused);
    expect(await save(t.db, admin, policy, { title: 'Two' })).toEqual(refused);
    expect(await versionsOf(policy.id)).toHaveLength(1);
  });

  it('of a policy to read only keep no earlier answer, should people be asked one day', async () => {
    const policy = await madePolicy(t.db, admin);
    const reader = { organisationId: admin.organisationId, userId: admin.id };
    await acceptCompanyPolicy(t.db, reader, { policyId: policy.id, version: 1 });
    await save(t.db, admin, policy, { content: TEXT('Two'), mustAccept: false });
    expect(await now(policy.id)).toMatchObject({ version: 2, accepted: 0 });
    await save(t.db, admin, (await now(policy.id))!, { mustAccept: true });
    expect(await openCompanyPolicy(t.db, reader)).toMatchObject({
      policy: { version: 2 },
      left: 1,
    });
  });

  it('make no version when only the switch moves, or nothing at all', async () => {
    const policy = await madePolicy(t.db, admin);
    expect(await save(t.db, admin, policy, {})).toEqual({ ok: true, policy });
    const saved = await save(t.db, admin, policy, { mustAccept: false });
    expect(saved).toMatchObject({
      ok: true,
      policy: { mustAccept: false, version: 1, revision: 1 },
    });
    const again = await save(t.db, admin, (await now(policy.id))!, { content: TEXT('Two') });
    expect(again).toMatchObject({ ok: true, policy: { version: 2 } });
  });

  it('are refused over a change the sender has not seen', async () => {
    const policy = await madePolicy(t.db, admin);
    await save(t.db, admin, policy, { mustAccept: false });
    expect(await save(t.db, admin, policy, { title: 'Late', acceptAgain: true })).toEqual({
      ok: false,
      refused: 'changed',
    });
    expect(await now(policy.id)).toMatchObject({ title: 'Code of conduct' });
  });
});

describe('a save that is sent again because its answer was lost', () => {
  const again = { content: TEXT('Two'), acceptAgain: true };

  it('is answered with what it saved, and saves nothing more', async () => {
    const policy = await madePolicy(t.db, admin);
    const first = await save(t.db, admin, policy, again);
    expect(first).toMatchObject({ ok: true, policy: { version: 2 } });
    expect(await save(t.db, admin, policy, again)).toEqual(first);
    expect(await versionsOf(policy.id)).toHaveLength(2);
  });

  it.each([
    ['other words', { content: TEXT('Three') }],
    ['another answer to who has to accept it', { acceptAgain: false }],
    ['the switch the other way', { mustAccept: false }],
    ['a draft of it', { publish: false }],
  ])('is refused as changed when it has %s', async (_what, other) => {
    const policy = await madePolicy(t.db, admin);
    await save(t.db, admin, policy, again);
    const late = await save(t.db, admin, policy, { ...again, ...other });
    expect(late).toEqual({ ok: false, refused: 'changed' });
    expect(await now(policy.id)).toMatchObject({ version: 2, content: TEXT('Two') });
  });

  it('is refused when something else was saved after it', async () => {
    const policy = await madePolicy(t.db, admin);
    await save(t.db, admin, policy, again);
    await save(t.db, admin, (await now(policy.id))!, { mustAccept: false });
    await save(t.db, admin, (await now(policy.id))!, { mustAccept: true });
    expect(await save(t.db, admin, policy, again)).toEqual({ ok: false, refused: 'changed' });
  });
});

describe('a policy that is written as a page', () => {
  const PAGE = (doc: StoredPageDoc) => ({ kind: 'page', doc }) as const;
  const bold = (text: string): StoredPageDoc => ({
    type: 'doc',
    content: [
      { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Rules' }] },
      { type: 'paragraph', content: [{ type: 'text', text, marks: [{ type: 'bold' }] }] },
    ],
  });
  const rowsOf = (id: string) =>
    t.db.select().from(companyPolicyVersions).where(eq(companyPolicyVersions.policyId, id));

  it('is kept whole, also in its version, and read by the people of the company', async () => {
    const content = PAGE(bold('Always'));
    const policy = await madePolicy(t.db, admin, { content });
    expect(policy).toMatchObject({ content, version: 1 });
    expect(await rowsOf(policy.id)).toMatchObject([{ doc: content.doc, body: null, url: null }]);
    const reader = { organisationId: admin.organisationId, userId: admin.id };
    expect((await openCompanyPolicy(t.db, reader)).policy).toMatchObject({ content });
    expect(await readMyPolicy(t.db, admin.organisationId, policy.id)).toMatchObject({ content });
    expect(await listMyPolicies(t.db, reader)).toMatchObject([{ id: policy.id, url: null }]);
  });

  it('is no new version when it says the same, and is one when a word is bold', async () => {
    const policy = await madePolicy(t.db, admin, { content: PAGE(bold('Always')) });
    const same = await save(t.db, admin, policy, { content: PAGE(bold('Always')) });
    expect(same).toEqual({ ok: true, policy });
    const plain = PAGE(pageOfPolicyText('Always'));
    const changed = await save(t.db, admin, policy, { content: plain, acceptAgain: true });
    expect(changed).toMatchObject({ ok: true, policy: { version: 2, content: plain } });
  });

  it('takes the place of plain text only when the words are others', async () => {
    const policy = await madePolicy(t.db, admin, { content: TEXT('One\n\nTwo') });
    const given = PAGE(pageOfPolicyText('One\n\nTwo'));
    const moved = await save(t.db, admin, policy, { content: given, mustAccept: false });
    expect(moved).toMatchObject({
      ok: true,
      policy: { version: 1, mustAccept: false, content: policy.content },
    });
    const next = await save(t.db, admin, (await now(policy.id))!, { content: PAGE(bold('One')) });
    expect(next).toMatchObject({ ok: true, policy: { version: 2, content: PAGE(bold('One')) } });
    expect(await versionsOf(policy.id)).toEqual([
      { version: 1, body: 'One\n\nTwo' },
      { version: 2, body: null },
    ]);
  });
});

describe('deleting', () => {
  const remove = (id: string, revision = 0, who = admin) =>
    deleteCompanyPolicyDraft(t.db, who, RULES, { id, revision });

  it('takes a draft away, and says so in the audit log', async () => {
    const draft = await madePolicy(t.db, admin, { publish: false });
    expect(await remove(draft.id)).toEqual({ ok: true });
    expect(await now(draft.id)).toBeUndefined();
    expect((await auditAbout(t.db, draft.id)).at(-1)).toMatchObject({
      action: 'company_policy.deleted',
      actorId: admin.id,
      details: { name: 'Code of conduct' },
    });
    const party = { type: 'company_policy', id: draft.id };
    const nameOf = await t.db.transaction((tx) => nameParties(tx, admin.organisationId, [party]));
    expect(nameOf('company_policy', draft.id)).toMatchObject({
      name: 'Code of conduct',
      status: 'deleted',
    });
    expect(await remove(draft.id)).toEqual({ ok: false, refused: 'not_found' });
  });

  it('never takes a published policy, optional or not', async () => {
    for (const mustAccept of [true, false]) {
      const policy = await madePolicy(t.db, admin, { mustAccept });
      expect(await remove(policy.id)).toEqual({ ok: false, refused: 'published' });
      expect(await now(policy.id)).toEqual(policy);
      expect(await versionsOf(policy.id)).toHaveLength(1);
    }
  });

  it('is refused over a change unseen, for another company and without the right', async () => {
    const draft = await madePolicy(t.db, admin, { publish: false });
    await save(t.db, admin, draft, { title: 'Rules', publish: false });
    expect(await remove(draft.id, 0)).toEqual({ ok: false, refused: 'changed' });
    const other = await seedActor(t.db, await seedOrganisation(t.db), 'it_admin');
    expect(await remove(draft.id, 1, other)).toEqual({ ok: false, refused: 'not_found' });
    const manager = await seedActor(t.db, admin.organisationId, 'manager');
    expect(await remove(draft.id, 1, manager)).toEqual({ ok: false, refused: 'not_allowed' });
    expect(await now(draft.id)).toMatchObject({ title: 'Rules' });
  });
});

it('is not there for another company', async () => {
  const policy = await madePolicy(t.db, admin);
  const other = await seedActor(t.db, await seedOrganisation(t.db), 'it_admin');
  const given = { ...newPolicy(), id: policy.id, revision: 0, acceptAgain: true };
  expect(await changeCompanyPolicy(t.db, other, RULES, given)).toEqual({
    ok: false,
    refused: 'not_found',
  });
  expect(await findCompanyPolicy(t.db, other.organisationId, policy.id)).toBeUndefined();
  expect(await listCompanyPolicies(t.db, other.organisationId)).toEqual([]);
});

it('leaves what happened in the audit log', async () => {
  const policy = await madePolicy(t.db, admin);
  await save(t.db, admin, policy, { title: 'Rules', mustAccept: false, acceptAgain: false });
  const about = await auditAbout(t.db, policy.id);
  expect(about.map(({ action, details }) => [action, details])).toEqual([
    ['company_policy.created', {}],
    ['company_policy.published', { policyVersion: '1', acceptAgain: 'yes' }],
    ['company_policy.changed', { changed: ['title', 'mustAccept'] }],
    ['company_policy.published', { policyVersion: '2', acceptAgain: 'no' }],
  ]);
  expect(about.every(({ actorId }) => actorId === admin.id)).toBe(true);
});

describe('the tables', () => {
  it('never change a version or an acceptance', async () => {
    const policy = await madePolicy(t.db, admin);
    const reader = { organisationId: admin.organisationId, userId: admin.id };
    await acceptCompanyPolicy(t.db, reader, { policyId: policy.id, version: 1 });
    const RESTRICT = '23001';
    const words = t.db.update(companyPolicyVersions).set({ body: 'Other' });
    expect(await sqlStateOf(words.where(eq(companyPolicyVersions.policyId, policy.id)))).toBe(
      RESTRICT,
    );
    const when = t.db.update(companyPolicyAcceptances).set({ acceptedAt: new Date(0) });
    expect(await sqlStateOf(when.where(eq(companyPolicyAcceptances.policyId, policy.id)))).toBe(
      RESTRICT,
    );
  });

  it('take one kind of words, and only https', async () => {
    const { organisationId } = admin;
    const insert = (words: object) =>
      constraintOf(
        t.db.insert(companyPolicies).values({ organisationId, title: 'Rules', ...words }),
      );
    expect(await insert({})).toBe('company_policies_one_content');
    expect(await insert({ url: 'http://example.test' })).toBe('company_policies_https');
    expect(await insert({ url: 'https://example.test' })).toBeUndefined();
    const doc = { type: 'doc', content: [] };
    expect(await insert({ doc })).toBeUndefined();
    expect(await insert({ doc, body: 'One' })).toBe('company_policies_one_content');
    expect(await insert({ doc: ['One'] })).toBe('company_policies_doc_size');
  });
});
