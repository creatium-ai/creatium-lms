import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createGroupByHand, updateGroupByHand } from '../groups/by-hand.js';
import { findGroup } from '../groups/read.js';
import { findPath, updateSeenPath } from '../learning-paths/index.js';
import { createUnit, updateUnit } from '../org-units-change.js';
import { updatePerson } from '../people/edit.js';
import { type PeopleActor } from '../people/types.js';
import { seedPath } from './learning-paths.js';
import { auditAbout, personRow, policy, seedActor, seedSignedIn } from './people.js';
import { openTestDb, seedOrganisation, seedPerson, type OpenTestDb } from './test-db.js';

let t: OpenTestDb;
let org: string;
let admin: PeopleActor;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());
beforeEach(async () => {
  org = await seedOrganisation(t.db);
  admin = await seedActor(t.db, org, 'it_admin');
});

describe('the email of a person', () => {
  const save = (id: string, changes: Parameters<typeof updatePerson>[4]) =>
    updatePerson(t.db, admin, policy('people'), id, changes);
  const invited = () => seedPerson(t.db, org, { status: 'invited', email: 'first@example.test' });

  it('stays when someone else changed it since it was seen, and nothing else is saved', async () => {
    const id = await invited();
    await save(id, { email: 'theirs@example.test' });

    const mine = { email: 'mine@example.test', displayName: 'Mine' };
    const answer = await save(id, { ...mine, was: { email: 'first@example.test' } });

    expect(answer).toEqual({ ok: false, refused: 'email_moved' });
    const now = await personRow(t.db, id);
    expect(now).toMatchObject({ email: 'theirs@example.test' });
    expect(now.displayName).not.toBe('Mine');
    expect(await auditAbout(t.db, id)).toHaveLength(1);
  });

  it('is saved when it is what was seen, also with a space behind it', async () => {
    const id = await invited();
    const was = { email: 'first@example.test ' };
    expect(await save(id, { email: 'mine@example.test', was })).toMatchObject({ ok: true });
  });

  it('is no conflict when it is what is asked for already', async () => {
    const id = await invited();
    const again = { email: 'mine@example.test', was: { email: 'first@example.test' } };
    await save(id, again);
    expect(await save(id, again)).toMatchObject({ ok: true });
    expect(await auditAbout(t.db, id)).toHaveLength(1);
  });

  it('is fixed first of all once they have signed in', async () => {
    const id = await seedSignedIn(t.db, org);
    const change = { email: 'mine@example.test', was: { email: 'older@example.test' } };
    expect(await save(id, change)).toEqual({ ok: false, refused: 'email_fixed' });
  });
});

describe('the name and description of a group', () => {
  const save = (id: string, changes: Parameters<typeof updateGroupByHand>[3]) =>
    updateGroupByHand(t.db, admin, id, changes);
  const aGroup = async () => {
    const made = await createGroupByHand(t.db, admin, { name: 'Sales', description: null });
    return made.ok ? made.group.id : '';
  };

  it('stay when someone else changed one of them since, which is named', async () => {
    const id = await aGroup();
    await save(id, { name: 'Sales west' });
    const mine = { name: 'Sales east', description: 'Mine' };
    const was = { name: 'Sales', description: null };
    expect(await save(id, { ...mine, was })).toEqual({
      ok: false,
      refused: 'changed_meanwhile',
      fields: ['name'],
    });
    expect(await findGroup(t.db, org, id)).toMatchObject({ name: 'Sales west', description: null });
  });

  it('are saved when only the other one was changed, or when nothing says what was seen', async () => {
    const id = await aGroup();
    await save(id, { name: 'Sales west' });
    const answer = await save(id, { description: 'Mine', was: { description: '' } });
    expect(answer).toMatchObject({ group: { name: 'Sales west', description: 'Mine' } });
    expect(await save(id, { name: 'Last' })).toMatchObject({ group: { name: 'Last' } });
  });

  it('are no conflict when they are what is asked for already', async () => {
    const id = await aGroup();
    const again = { name: 'Sales east', was: { name: 'Sales' } };
    await save(id, again);
    expect(await save(id, again)).toMatchObject({ ok: true });
  });
});

describe('the title and description of a learning path', () => {
  const save = (id: string, changes: Parameters<typeof updateSeenPath>[3]) =>
    updateSeenPath(t.db, admin, id, changes);

  it('stay when someone else changed one of them since, which is named', async () => {
    const id = await seedPath(t.db, org, [], 'Start');
    await save(id, { title: 'Theirs', description: 'Theirs too' });
    const was = { title: 'Start', description: null };
    const answer = await save(id, { title: 'Mine', description: 'Mine', was });
    expect(answer).toEqual({ changed: ['title', 'description'] });
    expect(await findPath(t.db, org, id)).toMatchObject({ title: 'Theirs' });
    expect(await auditAbout(t.db, id)).toHaveLength(1);
  });

  it('are saved over what was seen, once more after a lost answer, and without `was`', async () => {
    const id = await seedPath(t.db, org, [], 'Start');
    const mine = { title: 'Mine', was: { title: 'Start' } };
    expect(await save(id, mine)).toMatchObject({ title: 'Mine' });
    expect(await save(id, mine)).toMatchObject({ title: 'Mine' });
    expect(await save(id, { title: 'Last' })).toMatchObject({ title: 'Last' });
  });

  it('of another company are not found', async () => {
    const id = await seedPath(t.db, await seedOrganisation(t.db), [], 'Start');
    expect(await save(id, { title: 'Mine', was: { title: 'Other' } })).toBeUndefined();
  });
});

describe('the name and place of a team', () => {
  const save = (id: string, patch: Parameters<typeof updateUnit>[3]) =>
    updateUnit(t.db, admin, id, patch);
  const aTeam = async (name: string, parentId: string | null = null) => {
    const made = await createUnit(t.db, admin, { name, kind: 'team', parentId });
    return 'unit' in made ? made.unit.id : '';
  };

  it('stay when someone else renamed or moved it since', async () => {
    const [id, west, east] = [await aTeam('Sales'), await aTeam('West'), await aTeam('East')];
    await save(id, { name: 'Theirs', parentId: west });
    expect(await save(id, { name: 'Mine', was: { name: 'Sales' } })).toEqual({
      refused: 'changed_meanwhile',
      fields: ['name'],
    });
    expect(await save(id, { parentId: east, was: { parentId: null } })).toEqual({
      refused: 'changed_meanwhile',
      fields: ['parentId'],
    });
    expect(await save(id, { kind: 'team' })).toMatchObject({
      unit: { name: 'Theirs', parentId: west },
    });
  });

  it('are saved over what was seen, once more after a lost answer, and without `was`', async () => {
    const [id, west] = [await aTeam('Sales'), await aTeam('West')];
    const move = { parentId: west, was: { parentId: null } };
    expect(await save(id, move)).toMatchObject({ unit: { parentId: west } });
    expect(await save(id, move)).toMatchObject({ unit: { parentId: west } });
    expect(await save(id, { parentId: null })).toMatchObject({ unit: { parentId: null } });
  });

  it('can be told from a place under itself, which is refused as before', async () => {
    const id = await aTeam('Sales');
    const inside = { parentId: id, was: { parentId: null } };
    expect(await save(id, inside)).toMatchObject({ refused: 'inside_itself' });
  });
});
