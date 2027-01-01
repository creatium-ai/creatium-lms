import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { joinDomainMember } from '../domain-join-member.js';
import { linkFirstSignIn } from '../first-sign-in.js';
import { inviteOne, inviteRows } from '../invites/__tests__/world.js';
import { auditEvents, users } from '../schema.js';
import { seedCourse } from './course-seeds.js';
import { seedRule, standing, withStatus } from './enrolment-rules.js';
import { auditAbout, personRow, roleRows, seedActor, seedSignedIn } from './people.js';
import { openTestDb, seedOrganisation, seedPerson, type OpenTestDb } from './test-db.js';

let t: OpenTestDb;
let organisationId: string;
let email: string;
const provision = vi.fn(async () => true);
const mayJoin = vi.fn(async () => true);
const displayName = 'Alex';

beforeAll(async () => {
  t = await openTestDb();
});
beforeEach(async () => {
  organisationId = await seedOrganisation(t.db);
  email = `${crypto.randomUUID()}@example.test`;
  provision.mockClear();
});
afterEach(() => vi.unstubAllEnvs());
afterAll(() => t.close());

const join = (address = email) =>
  t.db.transaction((tx) =>
    joinDomainMember(tx, { organisationId, email: address, displayName, provision, mayJoin }),
  );
const people = () => t.db.select().from(users).where(eq(users.organisationId, organisationId));
const audit = () =>
  t.db.select().from(auditEvents).where(eq(auditEvents.organisationId, organisationId));

it('adds one learner, records how they joined and applies the rules for everyone', async () => {
  const course = await seedCourse(t.db, organisationId);
  await seedRule(t.db, organisationId, course, { kind: 'organisation' });
  const elsewhere = await seedOrganisation(t.db);
  const other = await seedCourse(t.db, elsewhere);
  await seedRule(t.db, elsewhere, other, { kind: 'organisation' });

  expect((await Promise.all([join(), join()])).sort()).toEqual(['created', 'existing']);

  const rows = await people();
  expect(rows).toMatchObject([{ email, displayName, status: 'invited', externalId: null }]);
  const [{ id }] = rows;
  expect(provision).toHaveBeenCalledExactlyOnceWith({
    personId: id,
    organisationId,
    email,
    mayReuseAccount: expect.any(Function),
  });
  expect(await roleRows(t.db, id)).toEqual([]);
  expect(await auditAbout(t.db, id)).toMatchObject([
    { organisationId, action: 'person.joined_by_domain', details: {} },
  ]);
  expect(await standing(t.db, course)).toEqual([id]);
  expect(await standing(t.db, other)).toEqual([]);
  expect(await linkFirstSignIn(t.db, { email, subject: id })).toEqual({ linked: true });
  expect(await personRow(t.db, id)).toMatchObject({ status: 'active', externalId: id });
  expect(await standing(t.db, course)).toEqual([id]);
});

it('leaves an active person and their roles alone even when full', async () => {
  const admin = await seedActor(t.db, organisationId, 'admin');
  const before = await personRow(t.db, admin.id);
  vi.stubEnv('COMPANY_MAX_PEOPLE', '1');
  expect(await join(before.email)).toBe('existing');
  expect(await personRow(t.db, admin.id)).toEqual(before);
  expect(await roleRows(t.db, admin.id)).toEqual([{ role: 'admin', source: 'manual' }]);
  expect(provision).not.toHaveBeenCalled();
  expect(await audit()).toEqual([]);
});

it('leaves an open invite, its role and its reserved seat for the invite flow', async () => {
  const admin = await seedActor(t.db, organisationId, 'admin');
  const invited = await inviteOne(t.db, admin, {
    role: 'author',
    now: new Date(),
    expiresAt: new Date(Date.now() + 60_000),
  });
  const { personId } = invited;
  const before = await inviteRows(t.db, personId);
  vi.stubEnv('COMPANY_MAX_PEOPLE', '2');
  expect(await join(invited.email)).toBe('invite');
  expect(await inviteRows(t.db, personId)).toEqual(before);
  expect(await roleRows(t.db, personId)).toEqual([{ role: 'author', source: 'manual' }]);
  expect(provision).not.toHaveBeenCalled();
  expect(await people()).toHaveLength(2);
});

it('never replaces an expired invite or changes the waiting person', async () => {
  const admin = await seedActor(t.db, organisationId, 'admin');
  const invited = await inviteOne(t.db, admin, { expiresAt: new Date(0) });
  expect(await join(invited.email)).toBe('existing');
  expect(provision).not.toHaveBeenCalled();
  expect(await personRow(t.db, invited.personId)).toMatchObject({ status: 'invited' });
});

it.each([false, true])(
  'cannot bring someone back after deactivation (SCIM removal %s)',
  async (removed) => {
    const id = await seedPerson(t.db, organisationId, {
      email,
      ...withStatus('deactivated'),
      ...(removed && { source: 'scim', scimDeletedAt: new Date() }),
    });
    const before = await personRow(t.db, id);
    expect(await join()).toBe('unavailable');
    expect(await personRow(t.db, id)).toEqual(before);
    expect(provision).not.toHaveBeenCalled();
    expect(await audit()).toEqual([]);
  },
);

it.each(['true', 'false'])(
  'requires an invite for a second company when sharing is %s',
  async (shared) => {
    vi.stubEnv('COMPANY_SHARED_ACCOUNTS', shared);
    await seedSignedIn(t.db, await seedOrganisation(t.db), { email });
    expect(await join()).toBe('unavailable');
    expect(await people()).toEqual([]);
    expect(provision).not.toHaveBeenCalled();
  },
);

it('reserves the last place once for two different people', async () => {
  vi.stubEnv('COMPANY_MAX_PEOPLE', '1');
  const results = await Promise.all([join(), join('next@example.test')]);
  expect(results.sort()).toEqual(['created', 'unavailable']);
  expect(await people()).toHaveLength(1);
  expect(await audit()).toHaveLength(1);
  // No account is made for somebody who finds the company full.
  expect(provision).toHaveBeenCalledTimes(1);
});

it('undoes the person, enrollment and audit entry when joining was turned off meanwhile', async () => {
  const course = await seedCourse(t.db, organisationId);
  await seedRule(t.db, organisationId, course, { kind: 'organisation' });
  mayJoin.mockResolvedValueOnce(false);
  expect(await join()).toBe('unavailable');
  expect(provision).toHaveBeenCalledTimes(1);
  expect(await people()).toEqual([]);
  expect(await standing(t.db, course)).toEqual([]);
  expect(await audit()).toEqual([]);
});

it('rolls back the person, enrollment and audit entry on an account failure', async () => {
  const course = await seedCourse(t.db, organisationId);
  await seedRule(t.db, organisationId, course, { kind: 'organisation' });
  provision.mockRejectedValueOnce(new Error('server unavailable'));
  await expect(join()).rejects.toThrow('server unavailable');
  expect(await people()).toEqual([]);
  expect(await standing(t.db, course)).toEqual([]);
  expect(await audit()).toEqual([]);
  expect(await join()).toBe('created');
});

it('checks again when a directory adds the address elsewhere during provisioning', async () => {
  const other = await seedOrganisation(t.db);
  // PGlite uses one connection. Make the competing row visible inside the same transaction.
  const outcome = await t.db.transaction((tx) =>
    joinDomainMember(tx, {
      organisationId,
      email,
      displayName,
      mayJoin,
      provision: async () => {
        await tx.insert(users).values({ organisationId: other, email });
        return true;
      },
    }),
  );
  expect(outcome).toBe('unavailable');
  expect(await people()).toEqual([]);
  expect(await audit()).toEqual([]);
});
