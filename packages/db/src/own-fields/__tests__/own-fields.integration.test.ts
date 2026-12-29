import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { auditAbout, seedActor } from '../../__tests__/people.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../__tests__/test-db.js';
import { type PeopleActor } from '../../people/types.js';
import { changeOwnField, createOwnField, orderOwnFields } from '../change.js';
import { deleteOwnField } from '../delete.js';
import { listOwnFields } from '../read.js';
import { madeField, newField, RULES } from './seeds.js';

let t: OpenTestDb;
let actor: PeopleActor;
let stranger: PeopleActor;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());
beforeEach(async () => {
  actor = await seedActor(t.db, await seedOrganisation(t.db), 'admin');
  stranger = await seedActor(t.db, await seedOrganisation(t.db), 'admin');
});

const list = (by = actor) => listOwnFields(t.db, by.organisationId, 'person');
const listed = async (by = actor) => (await list(by)).fields;
const names = async (by = actor) => (await listed(by)).map(({ name }) => name);
const create = (more: Parameters<typeof newField>[0], by = actor) =>
  createOwnField(t.db, by, newField(more), RULES);
const change = (id: string, changes: Parameters<typeof changeOwnField>[3], by = actor) =>
  changeOwnField(t.db, by, id, changes, RULES);
const said = async (id: string) =>
  (await auditAbout(t.db, id)).map(({ action, details }) => [action, details]);

describe('making a field', () => {
  it('puts it last, with its choices in order, and records no more than that', async () => {
    const first = await madeField(t.db, actor, { name: 'Employee number', isUnique: true });
    const second = await madeField(t.db, actor, {
      name: 'Cost center',
      kind: 'choice',
      options: ['Sales', 'IT'],
    });
    expect(first).toMatchObject({ kind: 'text', isUnique: true, options: [], revision: 0 });
    expect(second.options.map(({ name }) => name)).toEqual(['Sales', 'IT']);
    expect(await listed()).toEqual([first, second]);
    expect(await said(second.id)).toEqual([['own_field.created', {}]]);
  });

  it('refuses a name that is taken or reserved, whatever its letters', async () => {
    await madeField(t.db, actor, { name: 'Cost center' });
    expect(await create({ name: 'COST CENTER' })).toEqual({ ok: false, refused: 'name_taken' });
    expect(await create({ name: 'Email' })).toEqual({ ok: false, refused: 'name_reserved' });
    expect(await names()).toEqual(['Cost center']);
    expect(await create({ name: 'Cost center' }, stranger)).toMatchObject({ ok: true });
  });

  it('refuses one more than the limit, and has room again after a deletion', async () => {
    const fields = [];
    for (let made = 0; made < RULES.limit; made += 1) {
      fields.push(await madeField(t.db, actor));
    }
    expect(await create({})).toEqual({ ok: false, refused: 'too_many' });
    expect(await create({}, stranger)).toMatchObject({ ok: true });
    await deleteOwnField(t.db, actor, fields[0].id, { revision: 0 });
    expect(await create({})).toMatchObject({ ok: true });
  });

  it('is made once with one key, also when the first answer was lost', async () => {
    const key = randomUUID();
    const first = await create({ name: 'Cost center', key });
    expect(await create({ name: 'Cost center', key: key.toUpperCase() })).toEqual(first);
    // The key stands for the first request, whatever comes with it later.
    expect(await create({ name: 'Another', kind: 'number', key })).toEqual(first);
    expect(await names()).toEqual(['Cost center']);
    expect(first.ok && (await said(first.field.id))).toHaveLength(1);
  });
});

describe('making a field again after a lost answer', () => {
  it('does not bring back what somebody else deleted since', async () => {
    const key = randomUUID();
    const given = { name: 'Cost center', key };
    const first = await create(given);
    const id = first.ok ? first.field.id : '';
    const other = await seedActor(t.db, actor.organisationId, 'admin');
    expect(await deleteOwnField(t.db, other, id, { revision: 0 })).toEqual({ ok: true });
    expect(await create(given)).toEqual({ ok: false, refused: 'deleted_meanwhile' });
    expect(await listed()).toEqual([]);
    expect(await said(id)).toHaveLength(2);
    // Another request is another field, also of the same name.
    const again = await create({ ...given, key: randomUUID() });
    expect(again).toMatchObject({ ok: true, field: { name: 'Cost center', revision: 0 } });
    expect(again.ok && again.field.id).not.toBe(id);
  });

  it('answers with the field as it is by now', async () => {
    const given = { name: 'Cost center', key: randomUUID() };
    const first = await create(given);
    const id = first.ok ? first.field.id : '';
    const changed = await change(id, { revision: 0, name: 'Cost centre' });
    expect(await create(given)).toEqual(changed);
  });

  it('refuses another field with the same key, and leaves the first as it is', async () => {
    const given = { name: 'Site', kind: 'choice', options: ['A', 'B'], key: randomUUID() } as const;
    const first = await create(given);
    const others = [
      { name: 'Office' },
      { options: ['A', 'C'] },
      { options: ['B', 'A'] },
      { managersSee: true },
      { kind: 'text', options: undefined },
    ] as const;
    for (const other of others) {
      const refused = { ok: false, refused: 'made_otherwise' };
      expect(await create({ ...given, ...other })).toEqual(refused);
    }
    expect(await create(given)).toEqual(first);
    expect(await names()).toEqual(['Site']);
    // Also once somebody has changed it: a kind never changes, so this is no retry.
    const id = first.ok ? first.field.id : '';
    await change(id, { revision: 0, name: 'Office' });
    const text = await create({ ...given, kind: 'text', options: undefined });
    expect(text).toEqual({ ok: false, refused: 'made_otherwise' });
  });

  it('answers with the field as it is, whatever the name, once it was changed', async () => {
    const given = { name: 'Site', key: randomUUID() };
    const first = await create(given);
    const id = first.ok ? first.field.id : '';
    const renamed = await change(id, { revision: 0, name: 'Office' });
    expect(await create({ ...given, name: 'Building' })).toEqual(renamed);
    expect(await names()).toEqual(['Office']);
    expect(await said(id)).toHaveLength(2);
  });
});

describe('changing a field', () => {
  it('saves what is new, and records which parts and nothing they hold', async () => {
    const { id } = await madeField(t.db, actor, { name: 'Number', isUnique: true });
    const now = { name: 'Employee number', managersSee: true, isUnique: false } as const;
    expect(await change(id, { revision: 0, ...now })).toMatchObject({
      ok: true,
      field: { id, ...now, revision: 1 },
    });
    expect((await said(id)).at(-1)).toEqual([
      'own_field.updated',
      { changed: ['name', 'managersSee', 'isUnique'] },
    ]);
  });

  it('keeps the ids of the choices that stay, also when two swap their names', async () => {
    const field = await madeField(t.db, actor, { kind: 'choice', options: ['A', 'B', 'C'] });
    const [a, b, c] = field.options;
    const options = [
      { key: randomUUID(), name: 'New' },
      { id: b.id, name: 'A' },
      { id: a.id, name: 'B' },
    ];
    const changed = await change(field.id, { revision: 0, options });
    expect(changed.ok && changed.field.options.slice(1)).toEqual(options.slice(1));
    expect(changed.ok && changed.field.options[0]).toMatchObject({ name: 'New' });
    expect(JSON.stringify(await listed())).not.toContain(c.id);
    // The same request again after a lost answer.
    expect(await change(field.id, { revision: 0, options })).toEqual(changed);
    expect(await said(field.id)).toHaveLength(2);
  });

  it('makes a new choice where one of the same name and place was', async () => {
    const field = await madeField(t.db, actor, { kind: 'choice', options: ['A', 'B'] });
    const [a, b] = field.options;
    const options = [{ key: randomUUID(), name: 'A' }, b];
    const changed = await change(field.id, { revision: 0, options });
    expect(changed).toMatchObject({ ok: true, field: { revision: 1 } });
    const now = changed.ok ? changed.field.options : [];
    expect(now.map(({ name }) => name)).toEqual(['A', 'B']);
    expect(now[0].id).not.toBe(a.id);
    expect(now[1].id).toBe(b.id);
    expect(await change(field.id, { revision: 0, options })).toEqual(changed);
    // Somebody else's new one of the same name is not this one.
    const other = [{ key: randomUUID(), name: 'A' }, b];
    expect(await change(field.id, { revision: 0, options: other })).toEqual({
      ok: false,
      refused: 'changed',
    });
  });

  it('never brings back a choice that was deleted, also with the key it was made with', async () => {
    const field = await madeField(t.db, actor, { kind: 'choice', options: ['A'] });
    const [a] = field.options;
    const added = { key: randomUUID(), name: 'New' };
    const first = await change(field.id, { revision: 0, options: [a, added] });
    await change(field.id, { revision: 1, options: [a] });
    const stale = await change(field.id, { revision: 0, options: [a, added] });
    expect(stale).toEqual({ ok: false, refused: 'changed' });
    const later = await change(field.id, { revision: 2, options: [a, added] });
    const [was, now] = [first, later].map((outcome) => outcome.ok && outcome.field.options[1]);
    expect(now).toMatchObject({ name: 'New' });
    expect(now).not.toEqual(was);
  });

  it('refuses a change made from an older version, and saves nothing of it', async () => {
    const { id } = await madeField(t.db, actor, { name: 'Number' });
    await change(id, { revision: 0, name: 'Employee number' });
    const late = { revision: 0, managersSee: true };
    expect(await change(id, late)).toEqual({ ok: false, refused: 'changed' });
    expect(await listed()).toMatchObject([{ name: 'Employee number', managersSee: false }]);
  });

  it('refuses choices of another field, or for what is no list', async () => {
    const other = await madeField(t.db, actor, { kind: 'choice', options: ['A'] });
    const field = await madeField(t.db, actor, { kind: 'choice', options: ['A'] });
    const { id } = await madeField(t.db, actor);
    expect(
      await change(field.id, { revision: 0, options: [{ id: other.options[0].id, name: 'B' }] }),
    ).toEqual({ ok: false, refused: 'no_such_option' });
    expect(await change(id, { revision: 0, options: [{ key: randomUUID(), name: 'B' }] })).toEqual({
      ok: false,
      refused: 'not_a_list',
    });
    expect(await listed()).toEqual([other, field, expect.objectContaining({ options: [] })]);
  });

  it('refuses a name that is taken or reserved', async () => {
    await madeField(t.db, actor, { name: 'Cost center' });
    const { id } = await madeField(t.db, actor, { name: 'Number' });
    const rename = (name: string) => change(id, { revision: 0, name });
    expect(await rename('cost center')).toEqual({ ok: false, refused: 'name_taken' });
    expect(await rename('Email')).toEqual({ ok: false, refused: 'name_reserved' });
    expect(await names()).toEqual(['Cost center', 'Number']);
  });
});

describe('the order of the fields', () => {
  const inOrder = async () => (await listed()).map(({ id }) => id);
  const order = (seen: string, ids: string[], by = actor) =>
    orderOwnFields(t.db, by, 'person', { seen, ids });
  const seenNow = async () => (await list()).order;
  const refused = { ok: false, refused: 'changed' };
  let [a, b, c]: string[] = [];
  beforeEach(async () => {
    [a, b, c] = [
      (await madeField(t.db, actor)).id,
      (await madeField(t.db, actor)).id,
      (await madeField(t.db, actor)).id,
    ];
  });

  it('is saved as a whole, and recorded once, also when it is asked for again', async () => {
    const seen = await seenNow();
    const saved = await order(seen, [b, a, c]);
    expect(saved).toEqual({ ok: true, ...(await list()) });
    expect(await inOrder()).toEqual([b, a, c]);
    expect(await order(seen, [b, a, c])).toEqual(saved);
    expect(await said(actor.organisationId)).toEqual([['own_field.reordered', {}]]);
  });

  it('of the second admin is refused when the first has saved another one', async () => {
    const other = await seedActor(t.db, actor.organisationId, 'admin');
    const seen = await seenNow();
    expect(await order(seen, [b, a, c])).toMatchObject({ ok: true });
    expect(await order(seen, [a, c, b], other)).toEqual(refused);
    expect(await inOrder()).toEqual([b, a, c]);
    // From what is there now, it is saved.
    expect(await order(await seenNow(), [a, c, b], other)).toMatchObject({ ok: true });
    expect(await inOrder()).toEqual([a, c, b]);
  });

  it('is not saved a second time after somebody put it back', async () => {
    const other = await seedActor(t.db, actor.organisationId, 'admin');
    const seen = await seenNow();
    await order(seen, [b, a, c]);
    await order(await seenNow(), [a, b, c], other);
    // The first request again, as its answer was lost: the fields are as it saw them once more.
    expect(await order(seen, [b, a, c])).toEqual(refused);
    expect(await inOrder()).toEqual([a, b, c]);
  });

  it('is refused when a field came or went since', async () => {
    const seen = await seenNow();
    await deleteOwnField(t.db, actor, c, { revision: 0 });
    expect(await order(seen, [c, b, a])).toEqual(refused);
    expect(await order(seen, [b, a])).toEqual(refused);
    const before = await seenNow();
    const { id: d } = await madeField(t.db, actor);
    expect(await order(before, [b, a])).toEqual(refused);
    expect(await inOrder()).toEqual([a, b, d]);
  });

  it('never takes a field of another company, or loses one', async () => {
    const theirs = await madeField(t.db, stranger);
    const seen = await seenNow();
    for (const ids of [[theirs.id], [a, b, theirs.id], [a, b], [a, b, b], []]) {
      expect(await order(seen, ids)).toEqual(refused);
    }
    expect(await said(actor.organisationId)).toEqual([]);
  });
});

describe('deleting a field', () => {
  it('takes its choices along and keeps its name in the record', async () => {
    const { id } = await madeField(t.db, actor, {
      name: 'Cost center',
      kind: 'choice',
      options: ['A'],
    });
    await change(id, { revision: 0, managersSee: true });
    const remove = (revision: number) => deleteOwnField(t.db, actor, id, { revision });
    expect(await remove(0)).toEqual({ ok: false, refused: 'changed' });
    expect(await remove(1)).toEqual({ ok: true });
    expect(await remove(1)).toEqual({ ok: false, refused: 'not_found' });
    expect(await listed()).toEqual([]);
    expect((await said(id)).at(-1)).toEqual(['own_field.deleted', { name: 'Cost center' }]);
  });
});

it('nobody reaches the fields of another company', async () => {
  const field = await madeField(t.db, stranger, { kind: 'choice', options: ['A'] });
  const refused = { ok: false, refused: 'not_found' };
  expect(await change(field.id, { revision: 0, name: 'Mine' })).toEqual(refused);
  expect(await deleteOwnField(t.db, actor, field.id, { revision: 0 })).toEqual(refused);
  expect(await listed()).toEqual([]);
  expect(await listed(stranger)).toEqual([field]);
});
