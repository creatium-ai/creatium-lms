import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { auditAbout, policy, seedActor } from '../../__tests__/people.js';
import {
  openTestDb,
  seedOrganisation,
  seedPerson,
  sqlStateOf,
  type OpenTestDb,
} from '../../__tests__/test-db.js';
import { updatePerson } from '../../people/edit.js';
import { type PeopleActor } from '../../people/types.js';
import { ownFieldOptions, personFieldValues } from '../../schema.js';
import { eq } from 'drizzle-orm';
import { changeOwnField } from '../change.js';
import { deleteOwnField } from '../delete.js';
import { listOwnFields } from '../read.js';
import { type OwnFieldRow } from '../types.js';
import { useOfField } from '../use.js';
import { madeField, RULES } from './seeds.js';

let t: OpenTestDb;
let actor: PeopleActor;
let field: OwnFieldRow;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());

/** Three people: two in Sales, one in IT, and nobody in HR. */
beforeEach(async () => {
  actor = await seedActor(t.db, await seedOrganisation(t.db), 'admin');
  field = await madeField(t.db, actor, {
    name: 'Cost center',
    kind: 'choice',
    options: ['Sales', 'IT', 'HR'],
  });
  const [sales, it] = field.options;
  for (const { id: value } of [sales, sales, it]) {
    const person = await seedPerson(t.db, actor.organisationId);
    const ownFields = [{ id: field.id, value }];
    await updatePerson(t.db, actor, policy('people'), person, { ownFields });
  }
});

const rows = () =>
  t.db.select().from(personFieldValues).where(eq(personFieldValues.fieldId, field.id));

/** What stands for whoever has a value now. */
const hashNow = async () =>
  (await useOfField(t.db, actor.organisationId, field.id))?.peopleHash ?? undefined;
const HASH = expect.stringMatching(/^[0-9a-f]{64}$/);

const give = (who: string, value: string | null) =>
  updatePerson(t.db, actor, policy('people'), who, { ownFields: [{ id: field.id, value }] });
const having = async (option: string) =>
  (await rows()).filter(({ optionId }) => optionId === option);

/** As many people as before, but others: one of them gives it up, and somebody new gets it. */
async function swapOne(option: string): Promise<void> {
  const [{ userId }] = await having(option);
  await give(userId, null);
  await give(await seedPerson(t.db, actor.organisationId), option);
}

it('says how many people have a value, and which', async () => {
  const [sales, it] = field.options;
  expect(await useOfField(t.db, actor.organisationId, field.id)).toEqual({
    people: 3,
    peopleHash: HASH,
    options: [
      { id: sales.id, people: 2 },
      { id: it.id, people: 1 },
    ],
  });
  const other = await seedOrganisation(t.db);
  expect(await useOfField(t.db, other, field.id)).toBeUndefined();
  const empty = await madeField(t.db, actor);
  const nobody = { people: 0, peopleHash: null, options: [] };
  expect(await useOfField(t.db, actor.organisationId, empty.id)).toEqual(nobody);
});

describe('deleting a field that people have', () => {
  const remove = (peopleHash?: string) =>
    deleteOwnField(t.db, actor, field.id, { revision: 0, peopleHash });
  const refused = {
    ok: false,
    refused: 'in_use',
    lost: { people: 3, peopleHash: HASH, inUse: [{ name: 'Cost center', people: 3 }] },
  };

  it('is refused without what stands for them', async () => {
    expect(await remove()).toEqual(refused);
    expect(await remove('0'.repeat(64))).toEqual(refused);
    expect(await rows()).toHaveLength(3);
  });

  it('is refused when as many others have one by now', async () => {
    const seen = await hashNow();
    await swapOne(field.options[0].id);
    expect(await rows()).toHaveLength(3);
    expect(await remove(seen)).toEqual(refused);
    expect(await rows()).toHaveLength(3);
  });

  it('goes through when nobody has a value any more', async () => {
    const seen = await hashNow();
    await Promise.all((await rows()).map(({ userId }) => give(userId, null)));
    expect(await remove(seen)).toEqual({ ok: true });
    expect((await auditAbout(t.db, field.id)).at(-1)?.details).toEqual({ name: 'Cost center' });
  });

  it('takes the values along of exactly those who were seen', async () => {
    expect(await remove(await hashNow())).toEqual({ ok: true });
    expect(await rows()).toEqual([]);
    expect((await listOwnFields(t.db, actor.organisationId, 'person')).fields).toEqual([]);
    expect((await auditAbout(t.db, field.id)).at(-1)?.details).toEqual({
      name: 'Cost center',
      people: '3',
    });
  });
});

describe('a choice that people have', () => {
  const change = (options: { id?: string; name: string }[], seenPeopleHash?: string) =>
    changeOwnField(t.db, actor, field.id, { revision: 0, options, seenPeopleHash }, RULES);
  const said = async () =>
    (await auditAbout(t.db, field.id)).map(({ action, details }) => [action, details]).slice(1);
  /** What the refusal says stands for those who would lose it. */
  async function hashFor(options: { id: string; name: string }[]): Promise<string | undefined> {
    const outcome = await change(options);
    return outcome.ok ? undefined : (outcome.lost?.peopleHash ?? undefined);
  }

  it('stays on the list without what stands for those who have it', async () => {
    const [, , hr] = field.options;
    const inUse = [
      { name: 'Sales', people: 2 },
      { name: 'IT', people: 1 },
    ];
    const refused = {
      ok: false,
      refused: 'option_in_use',
      lost: { people: 3, peopleHash: HASH, inUse },
    };
    // That everybody has a value is not what was asked: it says nothing of who has which choice.
    for (const hash of [undefined, '0'.repeat(64), await hashNow()]) {
      expect(await change([hr], hash)).toEqual(refused);
    }
    expect(await rows()).toHaveLength(3);
    expect(await said()).toEqual([]);
  });

  it('stays when as many others have it by now, and nobody loses it', async () => {
    const [sales, it] = field.options;
    const seen = await hashFor([it]);
    await swapOne(sales.id);
    expect(await change([it], seen)).toMatchObject({
      refused: 'option_in_use',
      lost: { people: 2 },
    });
    expect(await rows()).toHaveLength(3);
    expect(await said()).toEqual([]);
  });

  it('goes when nobody has it any more, and whoever has another keeps it', async () => {
    const [sales, it] = field.options;
    const seen = await hashFor([it]);
    await Promise.all((await having(sales.id)).map(({ userId }) => give(userId, null)));
    expect(await change([it], seen)).toMatchObject({ ok: true, field: { options: [it] } });
    expect(await rows()).toMatchObject([{ optionId: it.id }]);
    expect(await said()).toEqual([['own_field.updated', { changed: ['options'] }]]);
  });

  it('goes with the values of exactly those who were seen, and nobody is named', async () => {
    const [, it] = field.options;
    const seen = await hashFor([it]);
    const outcome = await change([it], seen);
    expect(outcome).toMatchObject({ ok: true, field: { options: [it], revision: 1 } });
    expect(await rows()).toMatchObject([{ optionId: it.id }]);
    // The same request again after a lost answer.
    expect(await change([it], seen)).toEqual(outcome);
    expect(await said()).toEqual([['own_field.updated', { changed: ['options'], people: '2' }]]);
  });

  it('can be renamed for all of them, and one that nobody has can go', async () => {
    const [sales, it] = field.options;
    const outcome = await change([{ ...sales, name: 'Field sales' }, it]);
    expect(outcome).toMatchObject({ ok: true, field: { options: [{ name: 'Field sales' }, it] } });
    expect(await rows()).toHaveLength(3);
  });

  it('is kept by the database itself', async () => {
    const [sales] = field.options;
    const deletion = t.db.delete(ownFieldOptions).where(eq(ownFieldOptions.id, sales.id));
    expect(await sqlStateOf(deletion)).toBe('23503');
  });
});
