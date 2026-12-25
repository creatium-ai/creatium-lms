import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { companyCount } from '../company-count.js';
import { createLms, lmsMadeBy, lmsOfAccount, type NewLms } from '../my-lms.js';
import { auditEvents, organisations, organisationSetups, users } from '../schema.js';
import { openTestDb, type OpenTestDb } from './test-db.js';

let t: OpenTestDb;
let serial = 0;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());

const account = () => {
  serial += 1;
  return { subject: `maker-${serial}`, email: `Maker${serial}@Example.test`, displayName: 'Ada' };
};
const wanted = (given: Partial<NewLms> = {}): NewLms => ({
  account: account(),
  name: 'Pine School',
  slug: `pine-${(serial += 1)}`,
  role: 'it_admin',
  requestId: 'req-1',
  maxPerAccount: 2,
  ...given,
});
const actorOf = (made: Awaited<ReturnType<typeof createLms>>) => {
  if (typeof made === 'string') {
    throw new Error(made);
  }
  return made.actor;
};

it('makes an LMS with the account as its active admin, and its setup still to do', async () => {
  const asked = wanted({ look: { mainColor: '#224466', accentColor: '#EBB136' } });
  const { organisationId, id } = actorOf(await createLms(t.db, asked));

  const [person] = await t.db.select().from(users).where(eq(users.id, id));
  expect(person).toMatchObject({
    organisationId,
    externalId: asked.account.subject,
    email: asked.account.email.toLowerCase(),
    status: 'active',
  });
  expect(person.linkedAt).toBeInstanceOf(Date);
  expect(await lmsOfAccount(t.db, asked.account.subject)).toEqual([
    {
      id: organisationId,
      name: 'Pine School',
      slug: asked.slug,
      logo: null,
      roles: ['it_admin'],
      unitRoles: [],
    },
  ]);
  const setups = await t.db
    .select()
    .from(organisationSetups)
    .where(eq(organisationSetups.organisationId, organisationId));
  expect(setups).toEqual([]);
  const events = await t.db
    .select({ action: auditEvents.action })
    .from(auditEvents)
    .where(eq(auditEvents.organisationId, organisationId));
  expect(events.map(({ action }) => action)).toEqual(
    expect.arrayContaining(['person.created', 'role.given']),
  );
});

it('leaves nothing behind for an address that is taken', async () => {
  const first = wanted();
  actorOf(await createLms(t.db, first));
  const second = wanted({ slug: first.slug });

  expect(await createLms(t.db, second)).toBe('taken');
  expect(await lmsOfAccount(t.db, second.account.subject)).toEqual([]);
});

it('stops at the most one account may make, and counts only open ones', async () => {
  const mine = account();
  const one = actorOf(await createLms(t.db, wanted({ account: mine })));
  actorOf(await createLms(t.db, wanted({ account: mine })));
  expect(await createLms(t.db, wanted({ account: mine }))).toBe('too_many');

  await t.db
    .update(organisations)
    .set({ closedAt: new Date() })
    .where(eq(organisations.id, one.organisationId));
  expect(await lmsMadeBy(t.db, mine.subject)).toBe(1);
  actorOf(await createLms(t.db, wanted({ account: mine })));
});

it('respects the most companies the whole install takes', async () => {
  expect(await createLms(t.db, wanted({ maxCompanies: 1 }))).toBe('full');
});

it('says how many companies there are with the new one, only where there is a limit', async () => {
  const before = await companyCount(t.db);
  expect(await createLms(t.db, wanted({ maxCompanies: 1000 }))).toMatchObject({
    companies: before + 1,
  });
  expect(await companyCount(t.db)).toBe(before + 1);
  expect(await createLms(t.db, wanted())).not.toHaveProperty('companies');
});
