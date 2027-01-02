import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { auditAbout, seedActor } from '../../__tests__/people.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../__tests__/test-db.js';
import { type PeopleActor } from '../../people/types.js';
import { companyPolicyAcceptances } from '../../schema.js';
import { createCompanyPolicy } from '../change.js';
import { deleteCompanyPolicyDraft } from '../delete.js';
import { acceptCompanyPolicy, listMyPolicies, openCompanyPolicy, readMyPolicy } from '../mine.js';
import { listPolicyPeople } from '../people.js';
import { findCompanyPolicy, listCompanyPolicies } from '../read.js';
import { stopCompanyPolicy } from '../stop.js';
import { LIMIT, madePolicy, newPolicy, RULES, save } from './seeds.js';

let t: OpenTestDb;
let admin: PeopleActor;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());
beforeEach(async () => {
  admin = await seedActor(t.db, await seedOrganisation(t.db), 'it_admin');
});

const stop = (id: string, revision = 0, who = admin) =>
  stopCompanyPolicy(t.db, who, RULES, { id, revision });
const me = () => ({ organisationId: admin.organisationId, userId: admin.id });
const accept = (policyId: string) => acceptCompanyPolicy(t.db, me(), { policyId, version: 1 });

describe('a policy that is no longer used', () => {
  it('asks nobody and is read by nobody, also by who had it open', async () => {
    const { id } = await madePolicy(t.db, admin);
    expect(await openCompanyPolicy(t.db, me())).toMatchObject({ left: 1 });
    expect(await stop(id)).toMatchObject({ ok: true, policy: { stoppedAt: expect.any(Date) } });
    expect(await openCompanyPolicy(t.db, me())).toEqual({ policy: null, left: 0 });
    expect(await listMyPolicies(t.db, me())).toEqual([]);
    expect(await listMyPolicies(t.db, me(), 'kind')).toEqual([]);
    expect(await readMyPolicy(t.db, admin.organisationId, id)).toBeUndefined();
    expect(await accept(id)).toBe('not_found');
  });

  it('keeps who accepted it, for admins', async () => {
    const { id } = await madePolicy(t.db, admin);
    await accept(id);
    await stop(id);
    const kept = t.db.select().from(companyPolicyAcceptances);
    expect(await kept.where(eq(companyPolicyAcceptances.policyId, id))).toHaveLength(1);
    const of = { organisationId: admin.organisationId, policyId: id };
    expect((await listPolicyPeople(t.db, of, { limit: 10 })).people).toMatchObject([
      { id: admin.id, acceptedVersion: 1 },
    ]);
    expect(await findCompanyPolicy(t.db, admin.organisationId, id)).toMatchObject({ accepted: 1 });
  });

  it('keeps who accepted only an earlier version, with that version', async () => {
    const policy = await madePolicy(t.db, admin);
    await accept(policy.id);
    await save(t.db, admin, policy, { title: 'Other', acceptAgain: true });
    const of = { organisationId: admin.organisationId, policyId: policy.id };
    const yes = async () =>
      (await listPolicyPeople(t.db, of, { accepted: true, limit: 10 })).people;
    expect(await yes()).toEqual([]);
    await stop(policy.id, 1);
    expect(await yes()).toMatchObject([{ id: admin.id, acceptedVersion: 1 }]);
    expect(await findCompanyPolicy(t.db, admin.organisationId, policy.id)).toMatchObject({
      accepted: 1,
    });
  });

  it('leaves room for another one, and is last in the list', async () => {
    const [first] = [await madePolicy(t.db, admin), await madePolicy(t.db, admin)];
    for (let at = 2; at < LIMIT; at++) {
      await madePolicy(t.db, admin);
    }
    const next = newPolicy({ title: 'Next' });
    const create = () => createCompanyPolicy(t.db, admin, RULES, next);
    expect(await create()).toEqual({ ok: false, refused: 'too_many' });
    await stop(first.id);
    expect(await create()).toMatchObject({ ok: true });
    const list = await listCompanyPolicies(t.db, admin.organisationId);
    expect(list).toHaveLength(LIMIT + 1);
    expect(list.at(-1)).toMatchObject({ id: first.id });
  });

  it('stays as it is: it is not changed, and not deleted', async () => {
    const policy = await madePolicy(t.db, admin);
    await stop(policy.id);
    const now = (await findCompanyPolicy(t.db, admin.organisationId, policy.id))!;
    expect(await save(t.db, admin, now, { title: 'Other', acceptAgain: true })).toEqual({
      ok: false,
      refused: 'stopped',
    });
    const seen = { id: policy.id, revision: now.revision };
    expect(await deleteCompanyPolicyDraft(t.db, admin, RULES, seen)).toEqual({
      ok: false,
      refused: 'published',
    });
  });
});

describe('stopping', () => {
  it('twice is once, and it is in the audit log', async () => {
    const { id } = await madePolicy(t.db, admin);
    const first = await stop(id);
    expect(await stop(id)).toEqual(first);
    const about = await auditAbout(t.db, id);
    expect(about.filter(({ action }) => action === 'company_policy.stopped')).toMatchObject([
      { actorId: admin.id, details: {} },
    ]);
  });

  it('is refused for a draft, over a change unseen, for another company and without the right', async () => {
    const draft = await madePolicy(t.db, admin, { publish: false });
    expect(await stop(draft.id)).toEqual({ ok: false, refused: 'draft' });
    const policy = await madePolicy(t.db, admin);
    await save(t.db, admin, policy, { mustAccept: false });
    expect(await stop(policy.id, 0)).toEqual({ ok: false, refused: 'changed' });
    const other = await seedActor(t.db, await seedOrganisation(t.db), 'it_admin');
    expect(await stop(policy.id, 1, other)).toEqual({ ok: false, refused: 'not_found' });
    const manager = await seedActor(t.db, admin.organisationId, 'manager');
    expect(await stop(policy.id, 1, manager)).toEqual({ ok: false, refused: 'not_allowed' });
    expect(await findCompanyPolicy(t.db, admin.organisationId, policy.id)).toMatchObject({
      stoppedAt: null,
    });
  });
});
