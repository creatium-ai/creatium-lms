import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { auditAbout, seedActor } from '../../__tests__/people.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../__tests__/test-db.js';
import { type PeopleActor } from '../../people/types.js';
import { changeOwnField, createOwnField, deleteOwnField, orderOwnFields } from '../change.js';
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

const listed = (by = actor) => listOwnFields(t.db, by.organisationId, 'person');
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
    const options = [{ name: 'New' }, { id: b.id, name: 'A' }, { id: a.id, name: 'B' }];
    const changed = await change(field.id, { revision: 0, options });
    expect(changed.ok && changed.field.options.slice(1)).toEqual(options.slice(1));
    expect(changed.ok && changed.field.options[0]).toMatchObject({ name: 'New' });
    expect(JSON.stringify(await listed())).not.toContain(c.id);
    // The same request again after a lost answer.
    expect(await change(field.id, { revision: 0, options })).toEqual(changed);
    expect(await said(field.id)).toHaveLength(2);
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
    expect(await change(id, { revision: 0, options: [{ name: 'B' }] })).toEqual({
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
  const order = (was: string[], ids: string[], by = actor) =>
    orderOwnFields(t.db, by, 'person', { was, ids });
  const refused = { ok: false, refused: 'changed' };

  it('is saved as a whole, and recorded once, also when it is asked for again', async () => {
    const one = await madeField(t.db, actor);
    const two = await madeField(t.db, actor);
    const swap = () => order([one.id, two.id], [two.id, one.id]);
    expect(await swap()).toEqual({ ok: true, fields: [two, one] });
    // The same request after a lost answer: what it saw is no longer so, but what it wants is.
    expect(await swap()).toEqual({ ok: true, fields: [two, one] });
    expect(await said(actor.organisationId)).toEqual([['own_field.reordered', {}]]);
  });

  it('of the second admin is refused when the first has saved another one', async () => {
    const other = await seedActor(t.db, actor.organisationId, 'admin');
    const fields = [];
    for (let made = 0; made < 3; made += 1) {
      fields.push((await madeField(t.db, actor)).id);
    }
    const [a, b, c] = fields;
    expect(await order([a, b, c], [b, a, c])).toMatchObject({ ok: true });
    expect(await order([a, b, c], [a, c, b], other)).toEqual(refused);
    expect(await inOrder()).toEqual([b, a, c]);
    expect(await said(actor.organisationId)).toHaveLength(1);
    // From what is there now, it is saved.
    expect(await order([b, a, c], [a, c, b], other)).toMatchObject({ ok: true });
    expect(await inOrder()).toEqual([a, c, b]);
  });

  it('is refused when a field came or went since', async () => {
    const [one, two] = [await madeField(t.db, actor), await madeField(t.db, actor)];
    const three = await madeField(t.db, actor);
    expect(await order([one.id, two.id], [two.id, one.id])).toEqual(refused);
    await deleteOwnField(t.db, actor, three.id, { revision: 0 });
    const all = [one.id, two.id, three.id];
    expect(await order(all, [...all].reverse())).toEqual(refused);
    expect(await inOrder()).toEqual([one.id, two.id]);
  });

  it('never takes a field of another company, or loses one', async () => {
    const one = await madeField(t.db, actor);
    const theirs = await madeField(t.db, stranger);
    expect(await order([theirs.id], [theirs.id])).toEqual(refused);
    expect(await order([one.id], [theirs.id])).toEqual(refused);
    expect(await order([one.id], [])).toEqual(refused);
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
