import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { auditAbout, policy, seedActor } from './people.js';
import { constraintOf, openTestDb, seedOrganisation, type OpenTestDb } from './test-db.js';
import * as change from '../people/change.js';
import { type PeopleActor } from '../people/types.js';
import { organisationSetups, organisations, roleAssignments } from '../schema.js';
import { completeSetup, getSetup, type SetupRecord } from '../index.js';

const access = { ...policy('roles'), mayAct: (roles: string[]) => roles.includes('it_admin') };
const choices = { signIn: 'password', people: 'first-sign-in', content: 'empty' } as const;
const first = { name: 'North', choices, version: 0 };
let t: OpenTestDb;
let org: string;
let actor: PeopleActor;

beforeAll(async () => {
  t = await openTestDb();
});
beforeEach(async () => {
  org = await seedOrganisation(t.db);
  actor = await seedActor(t.db, org, 'it_admin');
});
afterAll(() => t.close());

const read = () => getSetup(t.db, org);
const save = (input: Parameters<typeof completeSetup>[3]) =>
  completeSetup(t.db, actor, access, input);

describe('completing setup', () => {
  it('locks the organisation to check the version even before there is a setup row', async () => {
    // PGlite runs one transaction at a time, so concurrent calls alone cannot test the lock.
    await t.db.transaction(async (tx) => {
      const stale = await completeSetup(tx, actor, access, { ...first, version: 1 });
      expect(stale).toBe('conflict');
      const { rows } = await tx.execute(sql`
        select 1 from pg_locks where pid = pg_backend_pid() and granted
          and relation = 'organisations'::regclass and mode = 'RowShareLock'`);
      expect(rows).toHaveLength(1);
    });
  });

  it('rechecks a role withdrawn while waiting for the organisation lock', async () => {
    const open = change.openScene;
    const opening = vi.spyOn(change, 'openScene').mockImplementationOnce(async (tx, by, policy) => {
      const scene = await open(tx, by, policy);
      await tx.delete(roleAssignments).where(eq(roleAssignments.userId, by.id));
      return scene;
    });
    try {
      expect(await save(first)).toBe('not_allowed');
      expect(await auditAbout(t.db, org)).toEqual([]);
    } finally {
      opening.mockRestore();
    }
  });

  it('accepts exactly one of two first saves by different admins', async () => {
    const other = await seedActor(t.db, org, 'it_admin');
    const second = {
      name: 'South',
      choices: { ...choices, content: 'upload' },
      version: 0,
    } as const;
    const results = await Promise.all([save(first), completeSetup(t.db, other, access, second)]);
    const winner = results[0] === 'conflict' ? 1 : 0;
    expect(results[1 - winner]).toBe('conflict');
    expect(results[winner]).toEqual({
      ...[first, second][winner],
      slug: null,
      completedAt: expect.any(Date),
      version: 1,
    });
    expect(await read()).toEqual(results[winner]);
    expect(await auditAbout(t.db, org)).toMatchObject([{ actorId: [actor, other][winner].id }]);
  });

  it('preserves the first completion time when an upgraded organisation supplies answers', async () => {
    const completedAt = new Date('2025-01-01T10:00:00Z');
    await t.db.insert(organisationSetups).values({ organisationId: org, completedAt });
    const [row] = await t.db.select().from(organisations).where(eq(organisations.id, org));
    const name = row.name;
    expect(await read()).toEqual({ name, slug: null, choices: null, completedAt, version: 1 });
    await save({ name, choices, version: 1 });
    expect(await read()).toEqual({ name, slug: null, choices, completedAt, version: 2 });
    expect(await auditAbout(t.db, org)).toMatchObject([
      { details: { changed: ['signIn', 'people', 'content'] } },
    ]);
  });

  it('finishes without answers, even when nothing changed, and only once', async () => {
    const { name } = await read();
    const saved = await save({ name, version: 0 });
    expect(saved).toEqual({
      name,
      slug: null,
      choices: null,
      completedAt: expect.any(Date),
      version: 1,
    });
    expect(await save({ name, version: 1 })).toEqual(saved);
    expect(await read()).toEqual(saved);
    expect(await auditAbout(t.db, org)).toMatchObject([
      { action: 'organisation.setup_completed', details: { changed: [] } },
    ]);
  });

  it('keeps old answers when none are sent, and records a later rename as one', async () => {
    const { completedAt } = (await save(first)) as SetupRecord;
    const renamed = { name: 'West', slug: null, choices, completedAt, version: 2 };
    expect(await save({ name: 'West', version: 1 })).toEqual(renamed);
    expect(await read()).toEqual(renamed);
    expect((await auditAbout(t.db, org)).map(({ action }) => action).sort()).toEqual([
      'organisation.renamed',
      'organisation.setup_completed',
    ]);
    expect(await save({ name: 'Old', version: 1 })).toBe('conflict');
  });

  it('can rename without finishing', async () => {
    const renamed = { name: 'West', slug: null, choices: null, completedAt: null, version: 0 };
    expect(await save({ name: 'West', finish: false, version: 0 })).toEqual(renamed);
    expect(await save({ name: 'West', finish: false, version: 0 })).toEqual(renamed);
    expect(await read()).toEqual(renamed);
    expect(await auditAbout(t.db, org)).toMatchObject([{ action: 'organisation.renamed' }]);
  });

  it('refuses a rename by someone who has not seen the name of today', async () => {
    const { name: previousName } = await read();
    const rename = { finish: false, version: 0, previousName } as const;
    expect(await save({ ...rename, name: 'West' })).toMatchObject({ name: 'West', version: 0 });
    // The second tab: there is no version to tell the two apart until setup is finished.
    expect(await save({ ...rename, name: 'East' })).toBe('conflict');
    expect(await save({ name: 'East', version: 0, previousName })).toBe('conflict');
    expect(await read()).toMatchObject({ name: 'West', completedAt: null });
    expect(await auditAbout(t.db, org)).toHaveLength(1);
    const seen = { ...rename, name: 'East', previousName: 'West' };
    expect(await save(seen)).toMatchObject({ name: 'East' });
  });

  it('rolls back the name and setup row when the audit insert fails', async () => {
    const before = await read();
    await t.db.execute(sql`alter table audit_events add constraint refuse_setup
      check (action <> 'organisation.setup_completed') not valid`);
    try {
      expect(await constraintOf(save(first))).toBe('refuse_setup');
      expect(await read()).toEqual(before);
      expect(await auditAbout(t.db, org)).toEqual([]);
    } finally {
      await t.db.execute(sql`alter table audit_events drop constraint refuse_setup`);
    }
  });
});
