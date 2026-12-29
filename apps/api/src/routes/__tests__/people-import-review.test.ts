import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { ImportCheckResponse } from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import {
  openTestDb,
  seedOrganisation,
  seedPerson,
  seedUnit,
  type OpenTestDb,
} from '@open-lms/db/testing';
import { localRequest } from '../../__tests__/local-request.js';
import {
  giveRoleRow,
  peopleApp,
  personRow,
  roleRows,
  seedPrincipal,
} from '../../__tests__/people.js';
import { type Principal } from '../../auth/principal.js';

let t: OpenTestDb;
let org: string;
let admin: Principal;
let id: string;
const email = 'lee@example.test';
const manager = `email,role\n${email},Manager`;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());
beforeEach(async () => {
  org = await seedOrganisation(t.db);
  admin = await seedPrincipal(t, org, 'admin');
  id = await seedPerson(t.db, org, { email, displayName: 'Lee' });
});
afterEach(() => vi.unstubAllEnvs());

const send = (path: string, csv: string) =>
  localRequest(peopleApp(t, admin), 'post', '/people/import' + path, Buffer.from(csv), {
    'content-type': 'text/csv',
  });

async function review(csv: string) {
  const res = await send('/check?updateExisting=true', csv);
  const { counts, changesKey } = ImportCheckResponse.parse(res.body);
  expect(counts.changed).toBe(1);
  expect(changesKey).toBeDefined();
  return (file = csv) => send(`?updateExisting=true&changes=${changesKey}`, file);
}

const conflict = {
  status: 409,
  body: { error: { code: 'conflict', details: [{ path: 'file.changed_since' }] } },
};

it('does not give the reviewed role to a different person now using the email', async () => {
  const save = await review(manager);
  const moved = await localRequest(peopleApp(t, admin), 'patch', '/people/' + id, {
    email: 'moved@example.test',
  });
  expect(moved.status).toBe(200);
  const replacement = await seedPerson(t.db, org, { email, displayName: 'Lee' });

  expect(await save()).toMatchObject(conflict);
  expect(await roleRows(t, replacement)).toEqual([]);
});

it('requires another review if the requested role changes in the file', async () => {
  const save = await review(`email,role\n${email},Creator`);
  expect(await save(manager)).toMatchObject(conflict);
  expect(await roleRows(t, id)).toEqual([]);
});

it('stops an unreviewed combination of roles granted by two admins', async () => {
  const save = await review(manager);
  await giveRoleRow(t, org, id, 'author');
  expect(await save()).toMatchObject(conflict);
  expect(await roleRows(t, id)).toEqual([{ role: 'author', source: 'manual' }]);
});

it('does not place someone in a different team that took the reviewed name', async () => {
  const team = await seedUnit(t.db, org, { name: 'Support' });
  const save = await review(`email,team\n${email},Support`);
  await t.db
    .update(schema.orgUnits)
    .set({ name: 'Operations' })
    .where(eq(schema.orgUnits.id, team));
  await seedUnit(t.db, org, { name: 'Support' });

  expect(await save()).toMatchObject(conflict);
  const { orgUnitMembers } = schema;
  expect(await t.db.select().from(orgUnitMembers).where(eq(orgUnitMembers.userId, id))).toEqual([]);
});

it('keeps an unrelated name correction while applying the reviewed role', async () => {
  const save = await review(manager);
  const renamed = await localRequest(peopleApp(t, admin), 'patch', '/people/' + id, {
    displayName: 'Lee Park',
  });
  expect(renamed.status).toBe(200);
  expect(await save()).toMatchObject({ status: 200, body: { changed: 1 } });
  expect((await personRow(t, id))?.displayName).toBe('Lee Park');
  expect(await roleRows(t, id)).toEqual([{ role: 'manager', source: 'manual' }]);
});

it('counts both invalid and excess rows when updating someone at a full company', async () => {
  vi.stubEnv('COMPANY_MAX_PEOPLE', '2');
  const csv = `email,name\nbad,Invalid\n${email},Lee Park\nnew@example.test,New`;
  const result = await send('?updateExisting=true&skipRefused=true', csv);
  expect(result.status).toBe(200);
  expect(result.body).toEqual({
    added: 0,
    changed: 1,
    existing: 0,
    skipped: 2,
    overLimit: 1,
    peopleLimit: 2,
  });
  expect((await personRow(t, id))?.displayName).toBe('Lee Park');
});
