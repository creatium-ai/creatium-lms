import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { pageOf } from './audit-log.js';
import { giveRoleRow, seedSignedIn } from './people.js';
import { openTestDb, seedOrganisation, seedUnit, type OpenTestDb } from './test-db.js';
import { groupRoleMappings } from '../schema.js';
import { findPersonBySubject, findPersonForSignIn } from '../sign-in.js';

let t: OpenTestDb;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());
afterEach(() => vi.useRealTimers());

const NOON = Date.parse('2030-01-01T12:00:00Z');
const at = (hours: number): Date => new Date(NOON + hours * 60 * 60 * 1000);

/** A person whose web sign-in at noon gave them the author role through the group `/Editors`. */
async function editor() {
  const organisationId = await seedOrganisation(t.db);
  const subject = crypto.randomUUID();
  const id = await seedSignedIn(t.db, organisationId, { externalId: subject });
  const map = (groupPath: string, role: string, orgUnitId?: string) =>
    t.db.insert(groupRoleMappings).values({ organisationId, groupPath, role, orgUnitId });
  const web = (signIn: Date | undefined, ...groups: string[]) =>
    findPersonForSignIn(t.db, subject, groups, 'first', signIn);
  const assistant = (hours: number) => {
    vi.useFakeTimers({ now: at(hours), toFake: ['Date'] });
    return findPersonBySubject(t.db, subject);
  };
  await map('/Editors', 'author');
  await web(at(0), '/Editors');
  return { organisationId, id, map, web, assistant };
}

describe('a role from a sign-in group, for an assistant', () => {
  it('counts for 24 hours after the last sign-in, and then says what is missing', async () => {
    const { assistant } = await editor();

    const within = await assistant(23.99);
    expect(within?.roles).toEqual(['author']);
    expect(within).not.toHaveProperty('rolesNeedSignIn');

    expect(await assistant(24)).toMatchObject({ roles: [], rolesNeedSignIn: true });
  });

  it('counts again after the next sign-in, without a new record in the audit log', async () => {
    const { organisationId, web, assistant } = await editor();
    await web(at(30), '/Editors');

    expect((await assistant(53))?.roles).toEqual(['author']);
    expect((await assistant(54))?.roles).toEqual([]);
    expect((await pageOf(t.db, organisationId)).events).toHaveLength(1);
  });

  it('is not carried on by a renewed session, nor taken back by an older one', async () => {
    const { web, assistant } = await editor();
    await web(at(10), '/Editors');
    const transaction = vi.spyOn(t.db, 'transaction');
    try {
      await web(at(10), '/Editors');
      await web(at(0), '/Editors');
      expect(transaction).not.toHaveBeenCalled();
    } finally {
      transaction.mockRestore();
    }

    expect((await assistant(33))?.roles).toEqual(['author']);
    expect((await assistant(34))?.roles).toEqual([]);
  });

  it('leaves a role given by hand, also the same one', async () => {
    const { organisationId, id, map, web, assistant } = await editor();
    await giveRoleRow(t.db, organisationId, id, 'author');
    await map('/Editors', 'auditor');
    await web(at(1), '/Editors');

    expect(await assistant(100)).toMatchObject({ roles: ['author'], rolesNeedSignIn: true });
  });

  it('says nothing is missing when the role is also held by hand', async () => {
    const { organisationId, id, assistant } = await editor();
    await giveRoleRow(t.db, organisationId, id, 'author');

    expect(await assistant(100)).not.toHaveProperty('rolesNeedSignIn');
  });

  it('counts from the next sign-in for a role from before the time was kept', async () => {
    const { map, web, assistant } = await editor();
    await map('/IT', 'auditor');
    await web(undefined, '/IT');
    await web(at(5), '/IT');

    expect((await assistant(6))?.roles).toEqual(['auditor']);
  });

  it('writes once for one sign-in while the clock of the sign-in server is ahead', async () => {
    const { web } = await editor();
    await web(at(2), '/Editors');
    const transaction = vi.spyOn(t.db, 'transaction');
    try {
      for (const seconds of [1, 2, 3]) {
        await web(new Date(at(2).getTime() + seconds * 1000), '/Editors');
      }
      expect(transaction).not.toHaveBeenCalled();
    } finally {
      transaction.mockRestore();
    }
  });

  it('ends for a role over one unit too', async () => {
    const { organisationId, map, web, assistant } = await editor();
    const orgUnitId = await seedUnit(t.db, organisationId);
    await map('/Leads', 'manager', orgUnitId);
    await web(at(1), '/Leads');

    expect((await assistant(24))?.unitRoles).toEqual([{ role: 'manager', orgUnitId }]);
    expect(await assistant(25)).not.toHaveProperty('unitRoles');
  });

  it('does not count while nobody can tell when they signed in', async () => {
    const { map, web, assistant } = await editor();
    await map('/IT', 'auditor');
    expect((await web(undefined, '/IT'))?.roles).toEqual(['auditor']);

    expect(await assistant(0)).toMatchObject({ roles: [], rolesNeedSignIn: true });
  });

  it('never ends on the web', async () => {
    const { web } = await editor();
    vi.useFakeTimers({ now: at(500), toFake: ['Date'] });

    const person = await web(at(0), '/Editors');
    expect(person?.roles).toEqual(['author']);
    expect(person).not.toHaveProperty('rolesNeedSignIn');
  });
});
