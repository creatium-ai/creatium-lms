import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { auditAbout, personRow, policy, seedActor } from '../../__tests__/people.js';
import {
  openTestDb,
  seedOrganisation,
  seedPerson,
  type OpenTestDb,
} from '../../__tests__/test-db.js';
import { linkFirstSignIn } from '../../first-sign-in.js';
import { organisations, users } from '../../schema.js';
import { createPerson } from '../edit.js';
import { importPeople } from '../import.js';
import { deactivatePerson, reactivatePerson } from '../status.js';
import { type PeopleActor } from '../types.js';

const rules = { people: policy('people'), roles: policy('roles') };
let t: OpenTestDb;
let admin: PeopleActor;
let other: PeopleActor;
const person = (email: string) => ({ email, displayName: null });
const create = (actor: PeopleActor, email: string) =>
  createPerson(t.db, actor, rules.people, person(email));
const peopleOf = (actor: PeopleActor) =>
  t.db.select().from(users).where(eq(users.organisationId, actor.organisationId));

beforeAll(async () => {
  t = await openTestDb();
});
beforeEach(async () => {
  vi.stubEnv('COMPANY_MAX_PEOPLE', '2');
  admin = await seedActor(t.db, await seedOrganisation(t.db), 'admin');
  other = await seedActor(t.db, await seedOrganisation(t.db), 'admin');
});
afterEach(() => vi.unstubAllEnvs());
afterAll(async () => t.close());

it('counts a waiting person once, including on first sign-in, and refuses only new additions', async () => {
  const email = 'waiting@example.test';
  expect(await create(admin, email)).toMatchObject({ ok: true });
  expect(await create(admin, email)).toEqual({ ok: false, refused: 'email_taken' });
  await expect(create(admin, 'full@example.test')).rejects.toMatchObject({
    kind: 'people',
    limit: 2,
  });
  expect(await create(other, 'theirs@example.test')).toMatchObject({ ok: true });
  vi.stubEnv('COMPANY_MAX_PEOPLE', '1');
  expect(await linkFirstSignIn(t.db, { subject: 'first', email })).toEqual({ linked: true });
  await expect(create(admin, 'above@example.test')).rejects.toMatchObject({ limit: 1 });
  expect(await peopleOf(admin)).toHaveLength(2);
  expect(await peopleOf(other)).toHaveLength(2);
});

it('returns a place on deactivation and rechecks reactivation without leaving audit changes', async () => {
  const id = await seedPerson(t.db, admin.organisationId);
  await deactivatePerson(t.db, admin, rules.people, id);
  const added = await create(admin, 'next@example.test');
  expect(added.ok).toBe(true);
  await expect(reactivatePerson(t.db, admin, rules.people, id)).rejects.toMatchObject({ limit: 2 });
  expect((await personRow(t.db, id)).status).toBe('deactivated');
  expect((await auditAbout(t.db, id)).map(({ action }) => action)).toEqual(['person.deactivated']);
  const theirs = await seedPerson(t.db, other.organisationId, {
    status: 'deactivated',
    deactivatedAt: new Date(),
  });
  expect(await reactivatePerson(t.db, other, rules.people, theirs)).toMatchObject({ ok: true });
});

it('keeps an overfull import atomic and skips only excess new people when asked', async () => {
  const emails = ['z@example.test', 'a@example.test', 'b@example.test'];
  const people = emails.map(person);
  await seedPerson(t.db, other.organisationId, { email: emails[1] });
  const run = (by: PeopleActor, skipRefused = false) =>
    importPeople(t.db, by, rules, { people, existing: 0, skipRefused });
  await expect(run(admin)).rejects.toMatchObject({ limit: 2, refused: 2 });
  expect(await peopleOf(admin)).toHaveLength(1);
  expect(await auditAbout(t.db, admin.organisationId)).toEqual([]);
  expect(await run(admin, true)).toMatchObject({
    ok: true,
    added: [{ email: emails[0] }],
    overLimit: 2,
    peopleLimit: 2,
  });
  expect(await run(other, true)).toMatchObject({
    ok: true,
    added: [],
    overLimit: 2,
    peopleLimit: 2,
  });
  expect(await peopleOf(other)).toHaveLength(2);
});

it('keeps additions unlimited when the setting is absent', async () => {
  vi.stubEnv('COMPANY_MAX_PEOPLE', undefined);
  for (const actor of [admin, other]) {
    expect(await create(actor, 'first@example.test')).toMatchObject({ ok: true });
    expect(await create(actor, 'second@example.test')).toMatchObject({ ok: true });
  }
});

it.each([undefined, '3'])(
  'rechecks an organisation closed after sign-in even with limit %s',
  async (limit) => {
    vi.stubEnv('COMPANY_MAX_PEOPLE', limit);
    await t.db
      .update(organisations)
      .set({ closedAt: new Date() })
      .where(eq(organisations.id, admin.organisationId));
    await expect(create(admin, 'late@example.test')).rejects.toThrow('This LMS is closed');
    expect(await create(other, 'allowed@example.test')).toMatchObject({ ok: true });
    expect(await peopleOf(admin)).toHaveLength(1);
  },
);
