import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  CompanyClosedError,
  listSupportRequests,
  saveSupportRequest,
  SUPPORT_LIMITS,
  supportRequestEmailed,
  type PeopleActor,
  type SavedSupportRequest,
} from '../index.js';
import { organisations, roleAssignments, supportRequests, users } from '../schema.js';
import { policy, seedActor } from './people.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from './test-db.js';

const input = { subject: 'A course will not open', message: 'It stays white.' };
let t: OpenTestDb;
let admin: PeopleActor;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());
beforeEach(async () => {
  await t.db.delete(organisations);
  admin = await seedActor(t.db, await seedOrganisation(t.db), 'it_admin');
});

const save = (actor = admin) => saveSupportRequest(t.db, actor, policy('roles'), input);
const saved = async (actor = admin) => (await save(actor)) as SavedSupportRequest;
const age = (span: string) =>
  t.db.update(supportRequests).set({ createdAt: sql`now() - ${span}::interval` });
async function fill(count: number, actor = admin): Promise<void> {
  for (let i = 0; i < count; i += 1) {
    expect(await save(actor)).toMatchObject({ request: input });
  }
}

describe('questions to the help address', () => {
  it('are kept, and marked once the email went out', async () => {
    const { request, company } = await saved();
    expect(request).toMatchObject({ ...input, askedBy: admin.id, status: 'open', emailedAt: null });
    expect(company.name).toEqual(expect.any(String));
    await supportRequestEmailed(t.db, request);
    const [row] = await listSupportRequests(t.db, admin.organisationId);
    expect(row).toMatchObject({ id: request.id, emailedAt: expect.any(Date) });
  });

  it('are listed for the whole company, newest first, and for no other', async () => {
    const other = await seedActor(t.db, await seedOrganisation(t.db), 'it_admin');
    const colleague = await seedActor(t.db, admin.organisationId, 'it_admin');
    const first = await saved();
    const second = await saved(colleague);
    const elsewhere = await saved(other);
    const ids = async (org: string) => (await listSupportRequests(t.db, org)).map(({ id }) => id);
    expect(await ids(admin.organisationId)).toEqual([second.request.id, first.request.id]);
    expect(await ids(other.organisationId)).toEqual([elsewhere.request.id]);
  });

  it('are marked in their own company only', async () => {
    const { request } = await saved();
    const organisationId = await seedOrganisation(t.db);
    await supportRequestEmailed(t.db, { id: request.id, organisationId });
    expect(await listSupportRequests(t.db, admin.organisationId)).toMatchObject([
      { emailedAt: null },
    ]);
  });

  it('stay when the person who asked is deleted', async () => {
    await save();
    await t.db.delete(users).where(eq(users.id, admin.id));
    expect(await listSupportRequests(t.db, admin.organisationId)).toMatchObject([
      { askedBy: null },
    ]);
  });
});

describe('who may ask, and how often', () => {
  it('refuses a person whose admin role was just taken away', async () => {
    await t.db.delete(roleAssignments).where(eq(roleAssignments.userId, admin.id));
    expect(await save()).toBe('not_allowed');
    expect(await t.db.select().from(supportRequests)).toEqual([]);
  });

  it('refuses a closed company', async () => {
    await t.db.update(organisations).set({ closedAt: new Date() });
    await expect(save()).rejects.toThrow(CompanyClosedError);
  });

  it('stops one person for 15 minutes, and not their colleague', async () => {
    await fill(SUPPORT_LIMITS.person);
    expect(await save()).toBe('too_many');
    const colleague = await seedActor(t.db, admin.organisationId, 'it_admin');
    await fill(1, colleague);
    await age('16 minutes');
    await fill(1);
  });

  it('stops a company for a day, and not another company', async () => {
    for (let sent = 0; sent < SUPPORT_LIMITS.company; sent += SUPPORT_LIMITS.person) {
      await fill(SUPPORT_LIMITS.person);
      await age('1 hour');
    }
    expect(await save()).toBe('too_many');
    await fill(1, await seedActor(t.db, await seedOrganisation(t.db), 'it_admin'));
    await age('25 hours');
    await fill(1);
  });

  it('counts requests made at the same moment', async () => {
    const answers = await Promise.all(Array.from({ length: 8 }, () => save()));
    expect(answers.filter((answer) => answer !== 'too_many')).toHaveLength(SUPPORT_LIMITS.person);
  });
});
