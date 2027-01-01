import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { auditAbout, policy, seedActor } from '../../__tests__/people.js';
import {
  openTestDb,
  seedOrganisation,
  seedPerson,
  type OpenTestDb,
} from '../../__tests__/test-db.js';
import { madeField } from '../../own-fields/__tests__/seeds.js';
import { ownValuesOf } from '../../own-fields/values-read.js';
import { pendingImportCodes, personFieldValues, users } from '../../schema.js';
import { importPeople, type ImportedPerson } from '../import.js';
import { peopleAt } from '../import-here.js';
import { clearPendingImportCodes, listPendingImportCodeIds } from '../pending-import-codes.js';

const rules = {
  people: policy('people'),
  roles: policy('roles'),
};
const person = (email: string, role = 'admin'): ImportedPerson => ({
  email,
  displayName: null,
  role,
});
const batch = (...people: ImportedPerson[]) => ({
  people,
  existing: 0,
  needsCode: (role: string) => role === 'admin' || role === 'auditor',
});
const later = new Date('2100-01-01');

let t: OpenTestDb;
beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());

async function setup() {
  const organisationId = await seedOrganisation(t.db);
  const actor = await seedActor(t.db, organisationId, 'it_admin');
  return { actor, organisationId };
}

it('queues only freshly added people with qualifying roles when enabled', async () => {
  const { actor, organisationId } = await setup();
  const existingEmail = 'existing@example.test';
  await seedPerson(t.db, organisationId, { email: existingEmail });
  const wanted = batch(
    person(existingEmail),
    person('fresh@example.test'),
    person('manager@example.test', 'manager'),
  );
  const first = await importPeople(t.db, actor, rules, wanted);
  expect(first).toMatchObject({
    ok: true,
    added: expect.arrayContaining([expect.objectContaining({ email: 'fresh@example.test' })]),
  });
  if (!first.ok) {
    throw new Error('import was refused');
  }
  const fresh = first.added.find(({ email }) => email === 'fresh@example.test')?.id;
  expect(await listPendingImportCodeIds(t.db, organisationId, later, 10)).toEqual([fresh]);

  expect(await importPeople(t.db, actor, rules, wanted)).toMatchObject({ ok: true, added: [] });
  expect(await listPendingImportCodeIds(t.db, organisationId, later, 10)).toEqual([fresh]);
  expect(
    await importPeople(t.db, actor, rules, {
      people: [person('disabled@example.test')],
      existing: 0,
    }),
  ).toMatchObject({ ok: true, added: [{ email: 'disabled@example.test' }] });
  expect(await listPendingImportCodeIds(t.db, organisationId, later, 10)).toEqual([fresh]);
  const before = (await peopleAt(t.db, organisationId, [existingEmail])).get(existingEmail);
  if (!before) {
    throw new Error('person not found');
  }
  expect(
    await importPeople(t.db, actor, rules, {
      ...batch(),
      changes: [{ before, role: 'admin' }],
    }),
  ).toMatchObject({ ok: true, added: [], changed: 1 });
  expect(await listPendingImportCodeIds(t.db, organisationId, later, 10)).toEqual([fresh]);
});

it('rolls back pending IDs with a rolled back import', async () => {
  const { actor, organisationId } = await setup();
  const pending = batch(person('rollback@example.test'));
  const interrupted = new Error('interrupted');
  await expect(
    t.db.transaction(async (tx) => {
      expect(await importPeople(tx, actor, rules, pending)).toMatchObject({ ok: true });
      expect(await listPendingImportCodeIds(tx, organisationId, later, 10)).toHaveLength(1);
      throw interrupted;
    }),
  ).rejects.toThrow(interrupted);
  expect(await listPendingImportCodeIds(t.db, organisationId, later, 10)).toEqual([]);
  expect(await t.db.$count(users, eq(users.email, 'rollback@example.test'))).toBe(0);
});

it('rolls back the person and field on setup failure and records them once on retry', async () => {
  const { actor, organisationId } = await setup();
  const email = 'queue-failure@example.test';
  const { id } = await madeField(t.db, actor, { isUnique: true });
  const run = (value: string) =>
    importPeople(t.db, actor, rules, batch({ ...person(email), ownFields: [{ id, value }] }));
  const pending = () => listPendingImportCodeIds(t.db, organisationId, later, 10);
  const audits = () => auditAbout(t.db, organisationId);
  const before = await audits();
  await t.db.execute(
    sql.raw(`alter table pending_import_codes
    add constraint probe_refuse_queue check (false) not valid`),
  );
  try {
    await expect(run('A')).rejects.toThrow(/insert into "pending_import_codes"/);
    expect(await t.db.$count(users, eq(users.email, email))).toBe(0);
    expect(await t.db.$count(personFieldValues, eq(personFieldValues.fieldId, id))).toBe(0);
    expect(await pending()).toEqual([]);
    expect(await audits()).toEqual(before);
  } finally {
    await t.db.execute(
      sql.raw('alter table pending_import_codes drop constraint probe_refuse_queue'),
    );
  }

  const retry = await run('A');
  if (!retry.ok) {
    throw new Error(retry.refused);
  }
  expect(retry.added).toHaveLength(1);
  const personId = retry.added[0].id;
  const fields = () => ownValuesOf(t.db, organisationId, personId, 'all');
  expect(await fields()).toEqual([{ id, value: 'A' }]);
  expect(await pending()).toEqual([personId]);
  const recorded = await audits();
  expect(recorded.slice(before.length)).toMatchObject([{ action: 'person.imported' }]);

  expect(await run('B')).toMatchObject({ ok: true, added: [], changed: 0 });
  expect(await fields()).toEqual([{ id, value: 'A' }]);
  expect(await pending()).toEqual([personId]);
  expect(await audits()).toEqual(recorded);
});

it('lists overdue IDs only for the tenant, and clears only its selected IDs', async () => {
  const one = await setup();
  const two = await setup();
  const first = await importPeople(
    t.db,
    one.actor,
    rules,
    batch(person('first@example.test'), person('second@example.test', 'auditor')),
  );
  const second = await importPeople(t.db, two.actor, rules, batch(person('other@example.test')));
  if (!first.ok || !second.ok) {
    throw new Error('import was refused');
  }
  const [firstId, secondId] = first.added.map(({ id }) => id);
  const [{ id: otherId }] = second.added;
  await expect(
    t.db
      .insert(pendingImportCodes)
      .values({ organisationId: one.organisationId, personId: otherId }),
  ).rejects.toThrow(/insert into "pending_import_codes"/);
  const cutoff = new Date('2020-01-01');
  await t.db
    .update(pendingImportCodes)
    .set({ createdAt: cutoff })
    .where(eq(pendingImportCodes.personId, firstId));
  expect(await listPendingImportCodeIds(t.db, one.organisationId, cutoff, 10)).toEqual([firstId]);
  expect(await listPendingImportCodeIds(t.db, one.organisationId, later, 1)).toEqual([firstId]);

  await clearPendingImportCodes(t.db, two.organisationId, [firstId]);
  expect(await listPendingImportCodeIds(t.db, one.organisationId, cutoff, 10)).toEqual([firstId]);
  await clearPendingImportCodes(t.db, one.organisationId, [firstId, otherId]);
  expect(await listPendingImportCodeIds(t.db, one.organisationId, later, 10)).toEqual([secondId]);
  expect(await listPendingImportCodeIds(t.db, two.organisationId, later, 10)).toEqual([otherId]);
  await t.db.delete(users).where(eq(users.id, otherId));
  expect(await listPendingImportCodeIds(t.db, two.organisationId, later, 10)).toEqual([]);
});
