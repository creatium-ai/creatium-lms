import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import {
  openTestDb,
  seedOrganisation,
  seedPerson,
  type OpenTestDb,
} from '../../__tests__/test-db.js';
import { type AuditActor } from '../../audit.js';
import { auditEvents, groups } from '../../schema.js';
import { createGroupByHand, updateGroupByHand } from '../index.js';

// The answer to the first try was lost, so the same press asks again, with the same key.

let t: OpenTestDb;
let org: string;
let actor: AuditActor;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());

const someoneIn = async (organisationId: string): Promise<AuditActor> => ({
  id: await seedPerson(t.db, organisationId),
  organisationId,
  requestId: 'req-1',
});
beforeEach(async () => {
  org = await seedOrganisation(t.db);
  actor = await someoneIn(org);
});

const make = (name: string, key?: string, by = actor) => createGroupByHand(t.db, by, { name, key });
const made = async (name: string, key?: string) => {
  const outcome = await make(name, key);
  if (!outcome.ok) {
    throw new Error(outcome.refused);
  }
  return outcome.group;
};
const count = async () => ({
  groups: await t.db.$count(groups, eq(groups.organisationId, org)),
  records: await t.db.$count(auditEvents, eq(auditEvents.organisationId, org)),
});

it('is the group made the first time, with one record', async () => {
  const key = crypto.randomUUID();
  const first = await made('Wardens', key);
  expect(await made('Wardens', key.toUpperCase())).toEqual(first);
  expect(await count()).toEqual({ groups: 1, records: 1 });
});

it('is that group as it is by now', async () => {
  const key = crypto.randomUUID();
  const { id } = await made('Wardens', key);
  await updateGroupByHand(t.db, actor, id, { name: 'Marshals' });
  expect(await made('Wardens', key)).toMatchObject({ id, name: 'Marshals' });
});

it('still says that a name is taken by any other group', async () => {
  const key = crypto.randomUUID();
  await made('Wardens', key);
  const taken = { ok: false, refused: 'name_taken' };
  expect(await make('Wardens')).toEqual(taken);
  expect(await make('Wardens', crypto.randomUUID())).toEqual(taken);
  // A colleague with the same key is somebody else, and so is anyone in another company.
  expect(await make('Wardens', key, await someoneIn(org))).toEqual(taken);
  const elsewhere = await make('Wardens', key, await someoneIn(await seedOrganisation(t.db)));
  expect(elsewhere).toMatchObject({ ok: true, group: { memberCount: 0 } });
});
